import { createHash, randomBytes } from 'node:crypto';
import { Role } from '@forge-loom/shared-types';
import type {
  CohortOptionsDto,
  CohortMembershipResultDto,
  CreatedStudentAccountDto,
} from '@forge-loom/shared-types';
import { Prisma, type Cohort, type Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';
import { hashPassword } from '../../utils/password.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { loadCompletions, type CourseCompletion } from '../progress/courseCompletion.js';
import { ensureSessionsForCourse } from '../sessions/session.service.js';
import { requireCourse, type CourseWithSyllabus } from '../courses/courseAccess.js';
import { loadNamedUsers } from '../users/displayName.js';
import type {
  AssignCohortMentorInput,
  AddCohortMembersInput,
  CreateCohortInput,
  ImportCohortMembersInput,
  UpdateCohortInput,
  UpdateCohortPhaseInput,
} from './cohort.validation.js';

type CohortPhase = 'activation' | 'bootcamp' | 'citadel';

// activation -> bootcamp -> citadel only, same forward-only convention as
// course status transitions — no stated use case for moving backwards.
const ALLOWED_PHASE_TRANSITIONS: Record<CohortPhase, CohortPhase[]> = {
  activation: ['bootcamp'],
  bootcamp: ['citadel'],
  citadel: [],
};

export const COHORT_INCLUDE = {
  college: { select: { id: true, name: true } },
  course: {
    select: {
      id: true,
      title: true,
      deliveryMode: true,
      status: true,
      trainerId: true,
      createdBy: true,
    },
  },
  members: { select: { studentId: true, createdAt: true } },
} satisfies Prisma.CohortInclude;

export type CohortWithRelations = Prisma.CohortGetPayload<{ include: typeof COHORT_INCLUDE }>;

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------

/** Batches a viewer may see, as a Prisma where clause. */
async function visibleCohortsWhere(viewer: AuthenticatedUser): Promise<Prisma.CohortWhereInput> {
  switch (viewer.role) {
    case Role.ForgeAdmin:
      return {};
    case Role.CollegeAdmin:
      if (!viewer.collegeId) throw new ApiError(403, 'This account is not associated with a college');
      return { collegeId: viewer.collegeId };
    case Role.Trainer:
      return { OR: [{ trainerId: viewer.userId }, { course: { trainerId: viewer.userId } }] };
    case Role.Mentor:
      return { mentorId: viewer.userId };
    case Role.CourseAdmin: {
      const profile = await prisma.courseAdminProfile.findUnique({ where: { userId: viewer.userId } });
      return profile ? { course: { createdBy: profile.id } } : { id: '__none__' };
    }
    case Role.Student:
      return { members: { some: { studentId: viewer.userId } } };
    default:
      return { id: '__none__' };
  }
}

async function requireVisibleCohort(
  cohortId: string,
  viewer: AuthenticatedUser
): Promise<CohortWithRelations> {
  const where = await visibleCohortsWhere(viewer);
  const cohort = await prisma.cohort.findFirst({
    where: { AND: [{ id: cohortId }, where] },
    include: COHORT_INCLUDE,
  });
  if (!cohort) {
    throw new ApiError(404, 'Batch not found');
  }
  return cohort;
}

/** Forge Admin, the owning Course Admin, or the batch's assigned trainer. */
async function canManageMembers(
  cohort: CohortWithRelations,
  viewer: AuthenticatedUser
): Promise<boolean> {
  if (viewer.role === Role.ForgeAdmin) return true;
  if (viewer.role === Role.Trainer) {
    return cohort.trainerId === viewer.userId || cohort.course?.trainerId === viewer.userId;
  }
  if (viewer.role === Role.CourseAdmin && cohort.course) {
    const profile = await prisma.courseAdminProfile.findUnique({
      where: { userId: viewer.userId },
      select: { id: true },
    });
    return profile?.id === cohort.course.createdBy;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

async function assertCollege(collegeId: string): Promise<void> {
  const college = await prisma.college.findUnique({ where: { id: collegeId } });
  if (!college) throw new ApiError(400, 'College not found');
}

async function assertCourse(courseId: string): Promise<CourseWithSyllabus> {
  const course = await requireCourse(courseId);
  if (course.status === 'archived') throw new ApiError(400, 'Archived courses cannot get new batches');
  return course;
}

async function assertCourseAdminOwnsCourse(
  courseId: string,
  viewer: AuthenticatedUser
): Promise<void> {
  if (viewer.role !== Role.CourseAdmin) return;
  const profile = await prisma.courseAdminProfile.findUnique({
    where: { userId: viewer.userId },
    select: { id: true },
  });
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { createdBy: true },
  });
  if (!profile || course?.createdBy !== profile.id) {
    throw new ApiError(403, 'You can only manage batches for courses you own');
  }
}

async function assertRoleUser(
  userId: string,
  role: Role,
  label: string,
  collegeId?: string
): Promise<void> {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      role: toPrismaEnum<PrismaRole>(role),
      ...(collegeId ? { collegeId } : {}),
    },
  });
  if (!user) {
    throw new ApiError(
      400,
      collegeId
        ? `Selected ${label} is not associated with this batch's college`
        : `Selected ${label} was not found`
    );
  }
  if (user.status === 'suspended') throw new ApiError(400, `Selected ${label} is suspended`);
}

// ---------------------------------------------------------------------------
// Membership side effects
// ---------------------------------------------------------------------------

/**
 * Gives batch members an active enrollment on the batch's course (free —
 * the batch, not a checkout, grants access). Existing active/completed
 * enrollments are left alone; an unfinished checkout is activated.
 */
async function enrollMembersInCourse(
  db: Prisma.TransactionClient,
  cohortId: string,
  courseId: string | null,
  studentIds: string[]
): Promise<void> {
  if (!courseId || studentIds.length === 0) return;

  const existing = await db.enrollment.findMany({
    where: { courseId, studentId: { in: studentIds } },
    select: { id: true, studentId: true, status: true },
  });
  const byStudent = new Map<string, { id: string; status: string }[]>();
  for (const e of existing) {
    byStudent.set(e.studentId, [...(byStudent.get(e.studentId) ?? []), e]);
  }

  for (const studentId of studentIds) {
    const rows = byStudent.get(studentId) ?? [];
    if (rows.some((r) => r.status === 'active' || r.status === 'completed')) continue;
    const pending = rows.find((r) => r.status === 'pending_payment');
    if (pending) {
      await db.enrollment.update({
        where: { id: pending.id },
        data: { status: 'active', paymentAmount: 0, paymentRef: `batch:${cohortId}` },
      });
    } else {
      await db.enrollment.create({
        data: {
          studentId,
          courseId,
          status: 'active',
          paymentAmount: 0,
          paymentRef: `batch:${cohortId}`,
        },
      });
    }
  }

}

/** Points members' StudentProfile.mentorId at the batch mentor (Mentor Rankings). */
async function syncMemberMentor(
  db: Prisma.TransactionClient,
  mentorUserId: string | null,
  studentIds: string[],
  previousMentorUserId?: string | null
): Promise<void> {
  if (studentIds.length === 0) return;
  if (mentorUserId) {
    const mentorProfile = await db.mentorProfile.findUnique({ where: { userId: mentorUserId } });
    if (!mentorProfile) return;
    await db.studentProfile.updateMany({
      where: { userId: { in: studentIds } },
      data: { mentorId: mentorProfile.id },
    });
    return;
  }
  if (previousMentorUserId) {
    const previousProfile = await db.mentorProfile.findUnique({
      where: { userId: previousMentorUserId },
    });
    if (!previousProfile) return;
    await db.studentProfile.updateMany({
      where: { userId: { in: studentIds }, mentorId: previousProfile.id },
      data: { mentorId: null },
    });
  }
}

async function notifyBatchUsers(
  db: Prisma.TransactionClient,
  userIds: string[],
  title: string,
  body: string
): Promise<void> {
  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.length === 0) return;
  await db.notification.createMany({
    data: uniqueIds.map((userId) => ({
      userId,
      type: 'batch_assigned',
      title,
      body,
    })),
  });
}

async function notifyBatchLeads(
  db: Prisma.TransactionClient,
  cohort: Cohort,
  studentCount: number
): Promise<void> {
  if (!studentCount) return;
  const course = cohort.courseId
    ? await db.course.findUnique({ where: { id: cohort.courseId }, select: { trainerId: true } })
    : null;
  const recipients = [...new Set([cohort.trainerId, cohort.mentorId, course?.trainerId].filter((id): id is string => Boolean(id)))];
  if (!recipients.length) return;
  await db.notification.createMany({
    data: recipients.map((userId) => ({
      userId,
      type: 'batch_assigned',
      title: `Students enrolled in ${cohort.name}`,
      body: `${studentCount} student${studentCount === 1 ? '' : 's'} joined your batch. Open the batch roster to review them.`,
    })),
  });
}

async function addStudentIds(
  db: Prisma.TransactionClient,
  cohort: Cohort,
  studentIds: string[],
  actorId: string
): Promise<{ added: string[]; alreadyMembers: number }> {
  const unique = [...new Set(studentIds)];
  const existing = await db.cohortMember.findMany({
    where: { cohortId: cohort.id, studentId: { in: unique } },
    select: { studentId: true },
  });
  const existingIds = new Set(existing.map((m) => m.studentId));
  const toAdd = unique.filter((id) => !existingIds.has(id));

  if (toAdd.length > 0) {
    await db.cohortMember.createMany({
      data: toAdd.map((studentId) => ({ cohortId: cohort.id, studentId, addedById: actorId })),
      skipDuplicates: true,
    });
    await enrollMembersInCourse(db, cohort.id, cohort.courseId, toAdd);
    await syncMemberMentor(db, cohort.mentorId, toAdd);
  }

  return { added: toAdd, alreadyMembers: existingIds.size };
}

async function cohortForMembershipTransaction(
  db: Prisma.TransactionClient,
  expected: CohortWithRelations
): Promise<Cohort> {
  const current = await db.cohort.findUnique({ where: { id: expected.id } });
  if (!current) throw new ApiError(404, 'Batch not found');
  if (current.status === 'archived') {
    throw new ApiError(409, 'Archived batches cannot add students');
  }
  if (
    current.collegeId !== expected.collegeId ||
    current.courseId !== expected.courseId ||
    current.trainerId !== expected.trainerId ||
    current.mentorId !== expected.mentorId
  ) {
    throw new ApiError(409, 'The batch changed while students were being added. Refresh and try again.');
  }
  return current;
}

/** Student accounts for the given ids; non-Forge-Admins are pinned to the batch college. */
async function resolveStudents(
  ids: string[],
  cohort: Cohort,
  viewer: AuthenticatedUser,
  db: Prisma.TransactionClient = prisma
): Promise<string[]> {
  if (ids.length === 0) return [];
  const students = await db.user.findMany({
    where: {
      id: { in: ids },
      role: toPrismaEnum<PrismaRole>(Role.Student),
      status: { not: 'suspended' },
      ...(viewer.role !== Role.ForgeAdmin && { collegeId: cohort.collegeId }),
    },
    select: { id: true },
  });
  if (students.length !== new Set(ids).size) {
    throw new ApiError(
      400,
      viewer.role === Role.ForgeAdmin
        ? 'One or more selected students were not found'
        : "One or more selected students are not at this batch's college"
    );
  }
  return students.map((s) => s.id);
}

function generateTemporaryPassword(): string {
  // 10 url-safe chars + a digit so it always passes "letters and numbers" rules.
  return `${randomBytes(8).toString('base64url').slice(0, 10)}7`;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export interface CohortView {
  cohort: CohortWithRelations;
  progressPercent: number;
  completions: Map<string, CourseCompletion>;
}

async function completionsFor(cohort: CohortWithRelations): Promise<Map<string, CourseCompletion>> {
  if (!cohort.course || cohort.members.length === 0) return new Map();
  const course = await requireCourse(cohort.course.id);
  return loadCompletions(
    course,
    cohort.members.map((m) => m.studentId)
  );
}

function averagePercent(completions: Map<string, CourseCompletion>): number {
  if (completions.size === 0) return 0;
  const total = [...completions.values()].reduce((sum, c) => sum + c.percent, 0);
  return Math.round(total / completions.size);
}

export interface CohortListFilter {
  collegeId?: string;
  courseId?: string;
}

async function serializableTransaction<T>(
  work: (db: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (
        attempt < 2 &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2034' || error.code === 'P2002')
      ) {
        continue;
      }
      throw error;
    }
  }
}

export async function getCohortOptions(
  viewer: AuthenticatedUser,
  collegeId?: string
): Promise<CohortOptionsDto> {
  if (viewer.role !== Role.CourseAdmin) {
    throw new ApiError(403, 'Only Course Admins can request course batch options');
  }

  const [profile, colleges] = await Promise.all([
    prisma.courseAdminProfile.findUnique({
      where: { userId: viewer.userId },
      select: { id: true },
    }),
    prisma.college.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);
  if (collegeId) await assertCollege(collegeId);

  const [courses, users] = await Promise.all([
    profile
      ? prisma.course.findMany({
          where: { createdBy: profile.id, status: { not: 'archived' } },
          orderBy: { title: 'asc' },
          select: { id: true, title: true, status: true },
        })
      : Promise.resolve([]),
    collegeId
      ? prisma.user.findMany({
          where: {
            collegeId,
            status: { not: 'suspended' },
            role: { in: ['trainer', 'mentor', 'student'] },
          },
          select: { id: true, role: true },
        })
      : Promise.resolve([]),
  ]);
  const names = await loadNamedUsers(users.map((user) => user.id));
  const peopleByRole = (role: 'trainer' | 'mentor' | 'student') =>
    users
      .filter((user) => user.role === role)
      .flatMap((user) => {
        const person = names.get(user.id);
        return person ? [person] : [];
      });

  return {
    colleges,
    courses,
    trainers: peopleByRole('trainer'),
    mentors: peopleByRole('mentor'),
    students: peopleByRole('student'),
  };
}

export async function listCohorts(
  viewer: AuthenticatedUser,
  filter: CohortListFilter = {}
): Promise<CohortView[]> {
  const scope = await visibleCohortsWhere(viewer);
  const cohorts = await prisma.cohort.findMany({
    where: {
      AND: [
        scope,
        filter.collegeId ? { collegeId: filter.collegeId } : {},
        filter.courseId ? { courseId: filter.courseId } : {},
      ],
    },
    include: COHORT_INCLUDE,
    orderBy: { startDate: 'desc' },
  });

  return Promise.all(
    cohorts.map(async (cohort) => {
      const completions = await completionsFor(cohort);
      return { cohort, completions, progressPercent: averagePercent(completions) };
    })
  );
}

export async function getCohort(cohortId: string, viewer: AuthenticatedUser): Promise<CohortView> {
  const cohort = await requireVisibleCohort(cohortId, viewer);
  const completions = await completionsFor(cohort);
  return { cohort, completions, progressPercent: averagePercent(completions) };
}

export async function listCohortMentorCandidates(
  cohortId: string,
  viewer: AuthenticatedUser
): Promise<{ id: string; name: string; email: string }[]> {
  const cohort = await requireVisibleCohort(cohortId, viewer);
  if (viewer.role !== Role.ForgeAdmin && viewer.role !== Role.CourseAdmin) {
    throw new ApiError(403, 'You cannot manage this batch mentor');
  }
  const mentors = await prisma.user.findMany({
    where: {
      role: toPrismaEnum<PrismaRole>(Role.Mentor),
      status: { not: 'suspended' },
      collegeId: cohort.collegeId,
    },
    select: { id: true, email: true },
    orderBy: { email: 'asc' },
  });
  const names = await loadNamedUsers(mentors.map((mentor) => mentor.id));
  return mentors.map((mentor) => ({
    id: mentor.id,
    name: names.get(mentor.id)?.name ?? mentor.email,
    email: mentor.email,
  }));
}

export async function assignCohortMentor(
  cohortId: string,
  input: AssignCohortMentorInput,
  viewer: AuthenticatedUser
): Promise<CohortView> {
  const cohort = await requireVisibleCohort(cohortId, viewer);
  if (viewer.role !== Role.ForgeAdmin && viewer.role !== Role.CourseAdmin) {
    throw new ApiError(403, 'You cannot manage this batch mentor');
  }

  if (input.mentorId) {
    const mentor = await prisma.user.findFirst({
      where: {
        id: input.mentorId,
        role: toPrismaEnum<PrismaRole>(Role.Mentor),
        status: { not: 'suspended' },
        collegeId: cohort.collegeId,
      },
      select: { id: true },
    });
    if (!mentor) throw new ApiError(400, 'Select an active mentor from this college');
  }

  const memberIds = cohort.members.map((member) => member.studentId);
  if (cohort.mentorId && cohort.mentorId !== input.mentorId && memberIds.length > 0) {
    const oldProfile = await prisma.mentorProfile.findUnique({
      where: { userId: cohort.mentorId },
      select: { id: true },
    });
    if (oldProfile) {
      const stillAssigned = await prisma.cohortMember.findMany({
        where: {
          cohortId: { not: cohort.id },
          studentId: { in: memberIds },
          cohort: { mentorId: cohort.mentorId },
        },
        select: { studentId: true },
      });
      const stillAssignedIds = new Set(stillAssigned.map((member) => member.studentId));
      const clearIds = memberIds.filter((studentId) => !stillAssignedIds.has(studentId));
      if (clearIds.length > 0) {
        await prisma.studentProfile.updateMany({
          where: { userId: { in: clearIds }, mentorId: oldProfile.id },
          data: { mentorId: null },
        });
      }
    }
  }

  await prisma.cohort.update({
    where: { id: cohort.id },
    data: { mentorId: input.mentorId },
  });
  if (input.mentorId) await syncMemberMentor(prisma, input.mentorId, memberIds);
  return getCohort(cohort.id, viewer);
}

// ---------------------------------------------------------------------------
// Mutations (Forge Admin and the owning Course Admin; deletion stays Forge Admin-only)
// ---------------------------------------------------------------------------

export async function createCohort(
  input: CreateCohortInput,
  actor: AuthenticatedUser
): Promise<CohortView> {
  await assertCollege(input.collegeId);
  if (actor.role === Role.CourseAdmin && !input.courseId) {
    throw new ApiError(400, 'Course Admin batches must be linked to an owned course');
  }
  let batchCourse: CourseWithSyllabus | null = null;
  if (input.courseId) {
    batchCourse = await assertCourse(input.courseId);
    await assertCourseAdminOwnsCourse(input.courseId, actor);
  }
  const collegeScope = actor.role === Role.CourseAdmin ? input.collegeId : undefined;
  if (input.trainerId) {
    await assertRoleUser(input.trainerId, Role.Trainer, 'trainer', collegeScope);
  }
  if (input.mentorId) {
    await assertRoleUser(input.mentorId, Role.Mentor, 'mentor', collegeScope);
  }
  const initialStudents = [...new Set(input.studentIds ?? [])];
  if (input.status === 'archived' && initialStudents.length > 0) {
    throw new ApiError(400, 'Create the batch as active before adding students');
  }
  if (initialStudents.length > 0) {
    const validStudents = await prisma.user.findMany({
      where: {
        id: { in: initialStudents },
        role: toPrismaEnum<PrismaRole>(Role.Student),
        status: { not: 'suspended' },
        ...(actor.role !== Role.ForgeAdmin && { collegeId: input.collegeId }),
      },
      select: { id: true },
    });
    if (validStudents.length !== initialStudents.length) {
      throw new ApiError(400, 'One or more selected students are not eligible for this batch');
    }
  }

  const cohort = await serializableTransaction(async (db) => {
    const duplicate = await db.cohort.findFirst({
      where: {
        collegeId: input.collegeId,
        name: { equals: input.name.trim(), mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (duplicate) throw new ApiError(409, 'A batch with this name already exists at this college');

    const created = await db.cohort.create({
      data: {
        collegeId: input.collegeId,
        name: input.name.trim(),
        description: input.description?.trim() || null,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        status: input.status,
        courseId: input.courseId ?? null,
        trainerId: input.trainerId ?? null,
        mentorId: input.mentorId ?? null,
      },
    });
    const ids = await resolveStudents(initialStudents, created, actor, db);
    const { added } = await addStudentIds(db, created, ids, actor.userId);
    await notifyBatchUsers(
      db,
      added,
      `You were added to ${created.name}`,
      'Open My Batches to see your course, trainer, mentor and class content.'
    );
    await notifyBatchLeads(db, created, added.length);
    if (created.mentorId) {
      await notifyBatchUsers(
        db,
        [created.mentorId],
        `You were assigned to ${created.name}`,
        'Open My Batches to review the course, schedule and student roster.'
      );
    }
    if (batchCourse) await ensureSessionsForCourse(batchCourse, db);
    return created;
  });

  return getCohort(cohort.id, actor);
}

export async function updateCohort(
  cohortId: string,
  input: UpdateCohortInput,
  actor: AuthenticatedUser
): Promise<CohortView> {
  const existing = await prisma.cohort.findUnique({
    where: { id: cohortId },
    include: {
      ...COHORT_INCLUDE,
    },
  });
  if (!existing) throw new ApiError(404, 'Batch not found');
  if (!(await canManageMembers(existing, actor)) && actor.role !== Role.ForgeAdmin) {
    throw new ApiError(403, 'You cannot change this batch');
  }

  if (input.collegeId) await assertCollege(input.collegeId);
  let nextCourse: CourseWithSyllabus | null = null;
  if (input.courseId) {
    nextCourse = await assertCourse(input.courseId);
    await assertCourseAdminOwnsCourse(input.courseId, actor);
  }

  const startDate = input.startDate ? new Date(input.startDate) : existing.startDate;
  const endDate = input.endDate ? new Date(input.endDate) : existing.endDate;
  if (endDate < startDate) throw new ApiError(400, 'End date must be on or after the start date');
  const nextCollegeId = input.collegeId ?? existing.collegeId;
  const nextCourseId = input.courseId === undefined ? existing.courseId : input.courseId;
  if (actor.role === Role.CourseAdmin) {
    if (!nextCourseId) throw new ApiError(400, 'Course Admin batches must remain linked to a course');
    await assertCourseAdminOwnsCourse(nextCourseId, actor);
  }

  const collegeScope = actor.role === Role.CourseAdmin ? nextCollegeId : undefined;
  const nextTrainerId = input.trainerId === undefined ? existing.trainerId : input.trainerId;
  const nextMentorId = input.mentorId === undefined ? existing.mentorId : input.mentorId;
  if (nextTrainerId) await assertRoleUser(nextTrainerId, Role.Trainer, 'trainer', collegeScope);
  if (nextMentorId) await assertRoleUser(nextMentorId, Role.Mentor, 'mentor', collegeScope);
  await serializableTransaction(async (db) => {
    const current = await db.cohort.findUnique({
      where: { id: cohortId },
      include: COHORT_INCLUDE,
    });
    if (!current) throw new ApiError(404, 'Batch not found');
    if (current.updatedAt.getTime() !== existing.updatedAt.getTime()) {
      throw new ApiError(409, 'The batch changed while you were editing it. Refresh and try again.');
    }

    const transactionCollegeId = input.collegeId ?? current.collegeId;
    const transactionCourseId = input.courseId === undefined ? current.courseId : input.courseId;
    const transactionStartDate = input.startDate ? new Date(input.startDate) : current.startDate;
    const transactionEndDate = input.endDate ? new Date(input.endDate) : current.endDate;
    if (transactionEndDate < transactionStartDate) {
      throw new ApiError(400, 'End date must be on or after the start date');
    }
    if (actor.role === Role.CourseAdmin) {
      if (!transactionCourseId) {
        throw new ApiError(400, 'Course Admin batches must remain linked to a course');
      }
      const profile = await db.courseAdminProfile.findUnique({
        where: { userId: actor.userId },
        select: { id: true },
      });
      const course = await db.course.findUnique({
        where: { id: transactionCourseId },
        select: { createdBy: true },
      });
      if (!profile || course?.createdBy !== profile.id) {
        throw new ApiError(403, 'You can only manage batches for courses you own');
      }
    }
    const nextName = input.name?.trim() ?? current.name;
    if (nextName !== current.name || transactionCollegeId !== current.collegeId) {
      const duplicate = await db.cohort.findFirst({
        where: {
          id: { not: cohortId },
          collegeId: transactionCollegeId,
          name: { equals: nextName, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ApiError(409, 'A batch with this name already exists at this college');
      }
    }

    const memberIds = current.members.map((member) => member.studentId);
    if (
      actor.role === Role.CourseAdmin &&
      transactionCollegeId !== current.collegeId &&
      memberIds.length > 0
    ) {
      const eligibleMembers = await db.user.count({
        where: {
          id: { in: memberIds },
          role: toPrismaEnum<PrismaRole>(Role.Student),
          collegeId: transactionCollegeId,
          status: { not: 'suspended' },
        },
      });
      if (eligibleMembers !== memberIds.length) {
        throw new ApiError(
          400,
          'Move the batch members to the selected college before changing its college'
        );
      }
    }

    const result = await db.cohort.update({
      where: { id: cohortId },
      data: {
        ...(input.name !== undefined && { name: input.name.trim() }),
        ...(input.description !== undefined && { description: input.description?.trim() || null }),
        ...(input.collegeId !== undefined && { collegeId: transactionCollegeId }),
        startDate: transactionStartDate,
        endDate: transactionEndDate,
        ...(input.status !== undefined && { status: input.status }),
        ...(input.courseId !== undefined && { courseId: input.courseId }),
        ...(input.trainerId !== undefined && { trainerId: input.trainerId }),
        ...(input.mentorId !== undefined && { mentorId: input.mentorId }),
      },
    });

    if (input.courseId !== undefined && input.courseId !== current.courseId) {
      await enrollMembersInCourse(db, result.id, result.courseId, memberIds);
    }
    if (input.mentorId !== undefined && input.mentorId !== current.mentorId) {
      await syncMemberMentor(db, result.mentorId, memberIds, current.mentorId);
    }
    if (
      input.courseId !== undefined &&
      input.courseId !== current.courseId &&
      nextCourse
    ) {
      await ensureSessionsForCourse(nextCourse, db);
    }

    const batchChanged =
      (input.name !== undefined && input.name.trim() !== current.name) ||
      (input.description !== undefined &&
        (input.description?.trim() || null) !== current.description) ||
      (input.collegeId !== undefined && input.collegeId !== current.collegeId) ||
      (input.startDate !== undefined &&
        transactionStartDate.getTime() !== current.startDate.getTime()) ||
      (input.endDate !== undefined && transactionEndDate.getTime() !== current.endDate.getTime()) ||
      (input.status !== undefined && input.status !== current.status) ||
      (input.courseId !== undefined && input.courseId !== current.courseId) ||
      (input.trainerId !== undefined && input.trainerId !== current.trainerId) ||
      (input.mentorId !== undefined && input.mentorId !== current.mentorId);
    if (batchChanged) {
      await notifyBatchUsers(
        db,
        [...memberIds, current.mentorId ?? '', result.mentorId ?? ''],
        `Batch updated: ${result.name}`,
        'The batch details or mentor assignment have changed. Open My Batches for the latest information.'
      );
    }
    return result;
  });
  return getCohort(cohortId, actor);
}

export async function deleteCohort(cohortId: string): Promise<void> {
  const cohort = await prisma.cohort.findUnique({ where: { id: cohortId } });
  if (!cohort) throw new ApiError(404, 'Batch not found');
  // Members and batch resources cascade; batch-scoped assessments fall back
  // to course-wide (SetNull). Enrollments are kept — they carry progress.
  await prisma.cohort.delete({ where: { id: cohortId } });
}

export async function advanceCohortPhase(
  cohortId: string,
  input: UpdateCohortPhaseInput,
  actor: AuthenticatedUser
): Promise<CohortView> {
  const cohort = await prisma.cohort.findUnique({ where: { id: cohortId } });
  if (!cohort) {
    throw new ApiError(404, 'Batch not found');
  }

  const allowed = ALLOWED_PHASE_TRANSITIONS[cohort.phase as CohortPhase];
  if (!allowed.includes(input.phase)) {
    throw new ApiError(400, `Cannot move a batch from "${cohort.phase}" to "${input.phase}"`);
  }

  await prisma.cohort.update({ where: { id: cohortId }, data: { phase: input.phase } });
  return getCohort(cohortId, actor);
}

// ---------------------------------------------------------------------------
// Members (Forge Admin, the owning Course Admin, or the assigned trainer)
// ---------------------------------------------------------------------------

async function requireManageableCohort(
  cohortId: string,
  viewer: AuthenticatedUser
): Promise<CohortWithRelations> {
  const cohort = await requireVisibleCohort(cohortId, viewer);
  if (!(await canManageMembers(cohort, viewer))) {
    throw new ApiError(403, 'You cannot change the students of this batch');
  }
  return cohort;
}

export async function addMembers(
  cohortId: string,
  input: AddCohortMembersInput,
  viewer: AuthenticatedUser
): Promise<CohortMembershipResultDto> {
  const cohort = await requireManageableCohort(cohortId, viewer);
  const course = cohort.courseId ? await requireCourse(cohort.courseId) : null;
  const { added, alreadyMembers } = await serializableTransaction(async (db) => {
    const current = await cohortForMembershipTransaction(db, cohort);
    const ids = await resolveStudents(input.studentIds, current, viewer, db);
    const result = await addStudentIds(db, current, ids, viewer.userId);
    await notifyBatchUsers(
      db,
      result.added,
      `You were added to ${current.name}`,
      'Open My Batches to see your course, trainer, mentor and class content.'
    );
    await notifyBatchLeads(db, current, result.added.length);
    if (result.added.length > 0 && course) await ensureSessionsForCourse(course, db);
    return result;
  });
  return { added: added.length, alreadyMembers, created: [], notFound: [], invalid: [] };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Bulk add from a spreadsheet: rows of name + email. Existing student
 * accounts are matched by email (case-insensitive). Unknown emails get a new
 * student account at the batch's college when createMissing is set —
 * otherwise they are reported back as notFound. Rows are processed in order;
 * the whole import is idempotent (re-uploading the same sheet adds nothing).
 */
export async function importMembers(
  cohortId: string,
  input: ImportCohortMembersInput,
  viewer: AuthenticatedUser
): Promise<CohortMembershipResultDto> {
  const cohort = await requireManageableCohort(cohortId, viewer);
  const course = cohort.courseId ? await requireCourse(cohort.courseId) : null;

  const invalidRows: CohortMembershipResultDto['invalid'] = [];
  const rowsByEmail = new Map<string, { name: string; email: string; row: number }>();
  input.rows.forEach((row, index) => {
    const email = row.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      invalidRows.push({ row: index + 2, value: row.email, reason: 'Not a valid email address' });
      return;
    }
    if (!rowsByEmail.has(email)) {
      rowsByEmail.set(email, { email, name: row.name?.trim() ?? '', row: index + 2 });
    }
  });

  const emails = [...rowsByEmail.keys()];
  const missingNames = new Map<string, { name: string; password: string }>();
  if (input.createMissing) {
    for (const [email, row] of rowsByEmail) {
      if (row.name) {
        missingNames.set(email, { name: row.name, password: generateTemporaryPassword() });
      }
    }
  }

  const result = await serializableTransaction(async (db) => {
    const current = await cohortForMembershipTransaction(db, cohort);
    const txInvalid = [...invalidRows];
    const txNotFound: string[] = [];
    const created: CreatedStudentAccountDto[] = [];
    const users = emails.length
      ? await db.user.findMany({
          where: { email: { in: emails, mode: 'insensitive' } },
          select: { id: true, email: true, role: true, collegeId: true, status: true },
        })
      : [];
    const userByEmail = new Map(users.map((user) => [user.email.toLowerCase(), user]));
    const studentIds: string[] = [];

    for (const [email, row] of rowsByEmail) {
      const user = userByEmail.get(email);
      if (user) {
        if (user.role !== 'student') {
          txInvalid.push({ row: row.row, value: email, reason: `Account is a ${user.role}, not a student` });
        } else if (user.status === 'suspended') {
          txInvalid.push({ row: row.row, value: email, reason: 'Student account is suspended' });
        } else if (viewer.role !== Role.ForgeAdmin && user.collegeId !== current.collegeId) {
          txInvalid.push({ row: row.row, value: email, reason: "Student is not at this batch's college" });
        } else {
          studentIds.push(user.id);
        }
        continue;
      }

      const missing = missingNames.get(email);
      if (!missing) {
        if (input.createMissing) {
          txInvalid.push({ row: row.row, value: email, reason: 'Name is required to create a new student' });
        } else {
          txNotFound.push(email);
        }
        continue;
      }
      const newUser = await db.user.create({
        data: {
          email,
          passwordHash: await hashPassword(missing.password),
          role: toPrismaEnum<PrismaRole>(Role.Student),
          collegeId: current.collegeId,
          studentProfile: { create: { name: missing.name, collegeId: current.collegeId } },
        },
      });
      let setupUrl: string | undefined;
      if (viewer.role === Role.CourseAdmin) {
        const setupToken = randomBytes(32).toString('base64url');
        await db.studentInvitation.create({
          data: {
            userId: newUser.id,
            tokenHash: createHash('sha256').update(setupToken).digest('hex'),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });
        const base = env.clientOrigin.split(',')[0]?.trim() || 'http://localhost:5173';
        const invite = new URL('/student/setup', base);
        invite.searchParams.set('token', setupToken);
        setupUrl = invite.toString();
      }
      studentIds.push(newUser.id);
      created.push({
        name: missing.name,
        email,
        ...(viewer.role !== Role.CourseAdmin && { temporaryPassword: missing.password }),
        ...(setupUrl && { setupUrl }),
      });
    }

    const validIds = await resolveStudents(studentIds, current, viewer, db);
    const { added, alreadyMembers } = await addStudentIds(db, current, validIds, viewer.userId);
    await notifyBatchUsers(
      db,
      added,
      `You were added to ${current.name}`,
      'Open My Batches to see your course, trainer, mentor and class content.'
    );
    await notifyBatchLeads(db, current, added.length);
    if (added.length > 0 && course) await ensureSessionsForCourse(course, db);
    return {
      added: added.length,
      alreadyMembers,
      created,
      notFound: txNotFound,
      invalid: txInvalid,
    };
  });
  return result;
}

export async function removeMember(
  cohortId: string,
  studentId: string,
  viewer: AuthenticatedUser
): Promise<void> {
  const cohort = await requireManageableCohort(cohortId, viewer);
  const result = await serializableTransaction(async (db) => {
    const removed = await db.cohortMember.deleteMany({ where: { cohortId, studentId } });
    if (removed.count > 0) {
      await notifyBatchUsers(
        db,
        [studentId],
        `You were removed from ${cohort.name}`,
        'Your membership in this batch was removed. Existing course enrollment and progress are retained.'
      );
    }
    return removed;
  });
  if (result.count === 0) throw new ApiError(404, 'Student is not in this batch');
}

/** Batch ids a student belongs to (used to scope batch resources/assessments). */
export async function cohortIdsForStudent(studentId: string): Promise<string[]> {
  const rows = await prisma.cohortMember.findMany({
    where: { studentId },
    select: { cohortId: true },
  });
  return rows.map((r) => r.cohortId);
}
