import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { Role } from '@forge-loom/shared-types';
import type { ClassResourceDto } from '@forge-loom/shared-types';
import type { Course, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { authenticate, type AuthenticatedUser } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  ACCESS_GRANTING_ENROLLMENT_STATUSES,
  isCourseAdminOwner,
  isCourseTrainer,
} from '../courses/courseAccess.js';
import { cohortIdsForStudent } from '../cohorts/cohort.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { loadNamedUsers } from '../users/displayName.js';

/**
 * Class content shared with students: assignment PDFs, slides, notes and
 * links (Drive, GitHub, docs ...). A resource belongs to a course and,
 * optionally, to one batch of that course — batch resources are only
 * visible to that batch's students.
 */

const RESOURCE_TYPES = ['pdf', 'link', 'assignment', 'slides', 'notes', 'video'] as const;

const createSchema = z.object({
  courseId: z.string().min(1, 'Select a course'),
  cohortId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(2, 'Title is required').max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  type: z.enum(RESOURCE_TYPES),
  url: z.string().trim().url('Enter a full link starting with https://'),
});

const listQuerySchema = z.object({
  courseId: z.string().min(1).optional(),
  cohortId: z.string().min(1).optional(),
});

/** Super Admin, the course trainer/owner, or the trainer of one of its batches. */
export async function canManageCourseResources(
  course: Course,
  viewer: AuthenticatedUser
): Promise<boolean> {
  if (viewer.role === Role.ForgeAdmin) return true;
  if (isCourseTrainer(course, viewer.userId)) return true;
  if (await isCourseAdminOwner(course, viewer.userId)) return true;
  if (viewer.role === Role.Trainer) {
    const count = await prisma.cohort.count({
      where: { courseId: course.id, trainerId: viewer.userId },
    });
    return count > 0;
  }
  return false;
}

/** Course ids whose resources the viewer manages (trainer / course admin / admin). */
async function managedCourseIds(viewer: AuthenticatedUser): Promise<string[] | 'all'> {
  if (viewer.role === Role.ForgeAdmin) return 'all';
  if (viewer.role === Role.Trainer) {
    const [courses, cohorts] = await Promise.all([
      prisma.course.findMany({ where: { trainerId: viewer.userId }, select: { id: true } }),
      prisma.cohort.findMany({
        where: { trainerId: viewer.userId, courseId: { not: null } },
        select: { courseId: true },
      }),
    ]);
    return [
      ...new Set([
        ...courses.map((c) => c.id),
        ...cohorts.map((c) => c.courseId).filter((id): id is string => Boolean(id)),
      ]),
    ];
  }
  if (viewer.role === Role.CourseAdmin) {
    const profile = await prisma.courseAdminProfile.findUnique({ where: { userId: viewer.userId } });
    if (!profile) return [];
    const courses = await prisma.course.findMany({
      where: { createdBy: profile.id },
      select: { id: true },
    });
    return courses.map((c) => c.id);
  }
  return [];
}

const RESOURCE_INCLUDE = {
  course: { select: { title: true } },
  cohort: { select: { name: true } },
} satisfies Prisma.ClassResourceInclude;

type ResourceRow = Prisma.ClassResourceGetPayload<{ include: typeof RESOURCE_INCLUDE }>;

async function toDtos(rows: ResourceRow[]): Promise<ClassResourceDto[]> {
  const names = await loadNamedUsers(
    rows.map((r) => r.uploadedById).filter((id): id is string => Boolean(id))
  );
  return rows.map((r) => {
    const uploader = r.uploadedById ? names.get(r.uploadedById) : undefined;
    return {
      id: r.id,
      courseId: r.courseId,
      courseTitle: r.course?.title ?? null,
      cohortId: r.cohortId,
      cohortName: r.cohort?.name ?? null,
      title: r.title,
      description: r.description,
      type: r.type,
      url: r.url,
      uploadedBy: uploader ? { id: uploader.id, name: uploader.name } : null,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) throw new ApiError(401, 'Not authenticated');
  return req.user;
}

async function list(req: Request, res: Response): Promise<void> {
  const viewer = requireUser(req);
  const query = listQuerySchema.parse(req.query);

  let where: Prisma.ClassResourceWhereInput;

  if (viewer.role === Role.Student) {
    const enrollments = await prisma.enrollment.findMany({
      where: {
        studentId: viewer.userId,
        status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] },
        ...(query.courseId && { courseId: query.courseId }),
      },
      select: { courseId: true },
    });
    const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
    const cohortIds = await cohortIdsForStudent(viewer.userId);
    where = {
      courseId: { in: courseIds },
      OR: [{ cohortId: null }, { cohortId: { in: cohortIds } }],
    };
  } else if (viewer.role === Role.Mentor) {
    const cohorts = await prisma.cohort.findMany({
      where: { mentorId: viewer.userId },
      select: { id: true, courseId: true },
    });
    where = {
      OR: [
        { cohortId: { in: cohorts.map((c) => c.id) } },
        {
          cohortId: null,
          courseId: { in: cohorts.map((c) => c.courseId).filter((id): id is string => Boolean(id)) },
        },
      ],
    };
  } else {
    const ids = await managedCourseIds(viewer);
    where = ids === 'all' ? {} : { courseId: { in: ids } };
  }

  const rows = await prisma.classResource.findMany({
    where: {
      AND: [
        where,
        query.courseId ? { courseId: query.courseId } : {},
        query.cohortId ? { OR: [{ cohortId: query.cohortId }, { cohortId: null }] } : {},
      ],
    },
    include: RESOURCE_INCLUDE,
    orderBy: { createdAt: 'desc' },
  });
  res.json({ resources: await toDtos(rows) });
}

async function create(req: Request, res: Response): Promise<void> {
  const viewer = requireUser(req);
  const input = createSchema.parse(req.body);

  const course = await prisma.course.findUnique({ where: { id: input.courseId } });
  if (!course) throw new ApiError(404, 'Course not found');
  if (!(await canManageCourseResources(course, viewer))) {
    throw new ApiError(403, 'You cannot share content on this course');
  }

  let cohortName: string | null = null;
  if (input.cohortId) {
    const cohort = await prisma.cohort.findUnique({ where: { id: input.cohortId } });
    if (!cohort || cohort.courseId !== course.id) {
      throw new ApiError(400, 'That batch is not running this course');
    }
    cohortName = cohort.name;
  }

  const row = await prisma.classResource.create({
    data: {
      courseId: course.id,
      cohortId: input.cohortId ?? null,
      uploadedById: viewer.userId,
      title: input.title,
      description: input.description || null,
      type: input.type,
      url: input.url,
    },
    include: RESOURCE_INCLUDE,
  });

  // Let the students who can see it know.
  const recipients = input.cohortId
    ? (
        await prisma.cohortMember.findMany({
          where: { cohortId: input.cohortId },
          select: { studentId: true },
        })
      ).map((m) => m.studentId)
    : (
        await prisma.enrollment.findMany({
          where: { courseId: course.id, status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] } },
          select: { studentId: true },
        })
      ).map((e) => e.studentId);
  await Promise.all(
    [...new Set(recipients)].map((id) =>
      createNotification(
        id,
        'resource_shared',
        `New class content: ${input.title}`,
        `${course.title}${cohortName ? ` · ${cohortName}` : ''}`
      ).catch(() => undefined)
    )
  );

  const [dto] = await toDtos([row]);
  res.status(201).json({ resource: dto });
}

async function remove(req: Request, res: Response): Promise<void> {
  const viewer = requireUser(req);
  const id = req.params.id;
  if (!id) throw new ApiError(400, 'Missing resource id');

  const row = await prisma.classResource.findUnique({ where: { id }, include: { course: true } });
  if (!row) throw new ApiError(404, 'Resource not found');
  const allowed =
    row.uploadedById === viewer.userId || (await canManageCourseResources(row.course, viewer));
  if (!allowed) throw new ApiError(403, 'You cannot remove this resource');

  await prisma.classResource.delete({ where: { id } });
  res.status(204).end();
}

export const classResourceRouter = Router();

const VIEWERS = [Role.ForgeAdmin, Role.CourseAdmin, Role.Trainer, Role.Mentor, Role.Student];
const MANAGERS = [Role.ForgeAdmin, Role.CourseAdmin, Role.Trainer];

classResourceRouter.get('/', authenticate, authorize(...VIEWERS), asyncHandler(list));
classResourceRouter.post('/', authenticate, authorize(...MANAGERS), asyncHandler(create));
classResourceRouter.delete('/:id', authenticate, authorize(...MANAGERS), asyncHandler(remove));
