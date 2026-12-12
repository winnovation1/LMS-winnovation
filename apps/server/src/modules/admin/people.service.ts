import { randomBytes } from 'node:crypto';
import { Role } from '@forge-loom/shared-types';
import type {
  AdminCourseRowDto,
  CreatePersonResultDto,
  PersonRowDto,
  UserStatus,
} from '@forge-loom/shared-types';
import type { Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { fromPrismaEnum, toPrismaEnum } from '../../utils/prismaEnum.js';
import { hashPassword } from '../../utils/password.js';
import { createProfileForRole } from '../auth/profileFactory.js';
import { loadNamedUsers, nameFromEmail } from '../users/displayName.js';
import type { CreatePersonInput, UpdatePersonInput } from './admin.validation.js';

/** Roles the Super Admin manages from the People pages. */
export const MANAGED_PEOPLE_ROLES = [
  Role.Student,
  Role.Trainer,
  Role.Mentor,
  Role.CourseAdmin,
  Role.CollegeAdmin,
] as const;
export type ManagedPeopleRole = (typeof MANAGED_PEOPLE_ROLES)[number];

const COLLEGE_REQUIRED: Role[] = [Role.Student, Role.Trainer, Role.Mentor, Role.CollegeAdmin];

export async function listPeople(role: ManagedPeopleRole): Promise<PersonRowDto[]> {
  const users = await prisma.user.findMany({
    where: { role: toPrismaEnum<PrismaRole>(role) },
    orderBy: { createdAt: 'desc' },
    include: {
      college: { select: { name: true } },
      studentProfile: true,
      courseAdminProfile: { select: { name: true } },
      mentorProfile: { select: { _count: { select: { students: true } } } },
      _count: {
        select: {
          cohortMemberships: true,
          cohortsAsTrainer: true,
          cohortsAsMentor: true,
          coursesAsTrainer: true,
        },
      },
    },
  });

  const enrollmentCounts =
    role === Role.Student
      ? await prisma.enrollment.groupBy({
          by: ['studentId'],
          where: {
            studentId: { in: users.map((u) => u.id) },
            status: { in: ['active', 'completed'] },
          },
          _count: { _all: true },
        })
      : [];
  const enrolledBy = new Map(enrollmentCounts.map((r) => [r.studentId, r._count._all]));

  return users.map((u): PersonRowDto => {
    const sp = u.studentProfile;
    const batchCount =
      role === Role.Student
        ? u._count.cohortMemberships
        : role === Role.Trainer
          ? u._count.cohortsAsTrainer
          : role === Role.Mentor
            ? u._count.cohortsAsMentor
            : 0;
    const primaryCount =
      role === Role.Student
        ? (enrolledBy.get(u.id) ?? 0)
        : role === Role.Trainer
          ? u._count.coursesAsTrainer
          : role === Role.Mentor
            ? (u.mentorProfile?._count.students ?? 0)
            : 0;

    return {
      id: u.id,
      name: sp?.name || u.courseAdminProfile?.name || nameFromEmail(u.email),
      email: u.email,
      role: fromPrismaEnum<Role>(u.role),
      status: fromPrismaEnum<UserStatus>(u.status),
      collegeId: u.collegeId,
      collegeName: u.college?.name ?? null,
      createdAt: u.createdAt.toISOString(),
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      batchCount,
      primaryCount,
      builderScore: sp ? sp.builderScore : null,
      domain: sp?.domain ?? null,
      skills: sp?.skills ?? [],
      linkedIn: sp?.linkedIn ?? null,
    };
  });
}

async function personRow(userId: string, role: ManagedPeopleRole): Promise<PersonRowDto> {
  const rows = await listPeople(role);
  const row = rows.find((r) => r.id === userId);
  if (!row) throw new ApiError(404, 'User not found');
  return row;
}

function generatePassword(): string {
  return `${randomBytes(8).toString('base64url').slice(0, 10)}7`;
}

export async function createPerson(input: CreatePersonInput): Promise<CreatePersonResultDto> {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
  });
  if (existing) throw new ApiError(409, 'An account with this email already exists');

  const role = input.role as ManagedPeopleRole;
  if (COLLEGE_REQUIRED.includes(role) && !input.collegeId) {
    throw new ApiError(400, 'Select a college for this account');
  }
  if (input.collegeId) {
    const college = await prisma.college.findUnique({ where: { id: input.collegeId } });
    if (!college) throw new ApiError(400, 'College not found');
  }

  const temporaryPassword = input.password ? null : generatePassword();
  const collegeId = COLLEGE_REQUIRED.includes(role) ? (input.collegeId ?? undefined) : undefined;

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword(input.password ?? temporaryPassword!),
      role: toPrismaEnum<PrismaRole>(role),
      collegeId,
    },
  });
  await createProfileForRole(role, user.id, input.name.trim(), collegeId);

  if (role === Role.Student && (input.domain || input.skills?.length || input.linkedIn)) {
    await prisma.studentProfile.update({
      where: { userId: user.id },
      data: {
        domain: input.domain || null,
        skills: input.skills ?? [],
        linkedIn: input.linkedIn || null,
      },
    });
  }

  return { person: await personRow(user.id, role), temporaryPassword };
}

export async function updatePerson(userId: string, input: UpdatePersonInput): Promise<PersonRowDto> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new ApiError(404, 'User not found');
  const role = fromPrismaEnum<Role>(user.role);
  if (!(MANAGED_PEOPLE_ROLES as readonly Role[]).includes(role)) {
    throw new ApiError(400, 'This account cannot be edited here');
  }

  if (input.collegeId) {
    const college = await prisma.college.findUnique({ where: { id: input.collegeId } });
    if (!college) throw new ApiError(400, 'College not found');
    await prisma.user.update({ where: { id: userId }, data: { collegeId: input.collegeId } });
  }

  if (role === Role.Student) {
    await prisma.studentProfile.update({
      where: { userId },
      data: {
        ...(input.name !== undefined && { name: input.name.trim() }),
        ...(input.collegeId && { collegeId: input.collegeId }),
        ...(input.domain !== undefined && { domain: input.domain || null }),
        ...(input.skills !== undefined && { skills: input.skills }),
        ...(input.linkedIn !== undefined && { linkedIn: input.linkedIn || null }),
      },
    });
  } else if (role === Role.CourseAdmin && input.name) {
    await prisma.courseAdminProfile.update({
      where: { userId },
      data: { name: input.name.trim() },
    });
  } else if (input.collegeId) {
    if (role === Role.Trainer) {
      await prisma.trainerProfile.updateMany({
        where: { userId },
        data: { collegeId: input.collegeId },
      });
    }
    if (role === Role.Mentor) {
      await prisma.mentorProfile.updateMany({
        where: { userId },
        data: { collegeId: input.collegeId },
      });
    }
  }

  return personRow(userId, role as ManagedPeopleRole);
}

export async function listAllCourses(viewerUserId: string): Promise<AdminCourseRowDto[]> {
  const [courses, myProfile] = await Promise.all([
    prisma.course.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        courseAdmin: { select: { name: true } },
        _count: { select: { syllabus: true, cohorts: true } },
      },
    }),
    prisma.courseAdminProfile.findUnique({ where: { userId: viewerUserId } }),
  ]);

  const activeCounts = await prisma.enrollment.groupBy({
    by: ['courseId'],
    where: { status: { in: ['active', 'completed'] } },
    _count: { _all: true },
  });
  const activeByCourse = new Map(activeCounts.map((r) => [r.courseId, r._count._all]));
  const trainers = await loadNamedUsers(
    courses.map((c) => c.trainerId).filter((id): id is string => Boolean(id))
  );

  return courses.map((c) => ({
    id: c.id,
    title: c.title,
    status: c.status,
    deliveryMode: c.deliveryMode,
    price: Number(c.price),
    currency: c.currency,
    ownerName: c.courseAdmin?.name ?? null,
    trainer: c.trainerId ? (trainers.get(c.trainerId) ?? null) : null,
    modules: c._count.syllabus,
    activeStudents: activeByCourse.get(c.id) ?? 0,
    batchCount: c._count.cohorts,
    createdAt: c.createdAt.toISOString(),
    ownedByMe: Boolean(myProfile && c.createdBy === myProfile.id),
  }));
}
