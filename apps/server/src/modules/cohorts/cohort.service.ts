import { randomBytes } from 'node:crypto';
import { Role } from '@forge-loom/shared-types';
import type {
  CohortMembershipResultDto,
  CreatedStudentAccountDto,
} from '@forge-loom/shared-types';
import type { Cohort, Prisma, Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';
import { hashPassword } from '../../utils/password.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { loadCompletions, type CourseCompletion } from '../progress/courseCompletion.js';
import { createNotification } from '../notifications/notification.service.js';
import { ensureSessionsForCourse } from '../sessions/session.service.js';
import { requireCourse } from '../courses/courseAccess.js';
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

/** Forge Admin or the batch's trainer (College Admins only read batches). */
function canManageMembers(cohort: CohortWithRelations, viewer: AuthenticatedUser): boolean {
  if (viewer.role === Role.ForgeAdmin) return true;
  if (viewer.role === Role.Trainer) {
    return cohort.trainerId === viewer.userId || cohort.course?.trainerId === viewer.userId;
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

async function assertCourse(courseId: string): Promise<void> {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new ApiError(400, 'Course not found');
  if (course.status === 'archived') throw new ApiError(400, 'Archived courses cannot get new batches');
}

async function assertRoleUser(userId: string, role: Role, label: string): Promise<void> {
  const user = await prisma.user.findFirst({
    where: { id: userId, role: toPrismaEnum<PrismaRole>(role) },
  });
  if (!user) throw new ApiError(400, `Selected ${label} was not found`);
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
  cohortId: string,
  courseId: string | null,
  studentIds: string[]
): Promise<void> {
  if (!courseId || studentIds.length === 0) return;

  const existing = await prisma.enrollment.findMany({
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
      await prisma.enrollment.update({
        where: { id: pending.id },
        data: { status: 'active', paymentAmount: 0, paymentRef: `batch:${cohortId}` },
      });
    } else {
      await prisma.enrollment.create({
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

  // Offline courses need their session calendar before attendance can be taken.
  const course = await requireCourse(courseId);
  await ensureSessionsForCourse(course);
}

/** Points members' StudentProfile.mentorId at the batch mentor (Mentor Rankings). */
async function syncMemberMentor(mentorUserId: string | null, studentIds: string[]): Promise<void> {
  if (!mentorUserId || studentIds.length === 0) return;
  const mentorProfile = await prisma.mentorProfile.findUnique({ where: { userId: mentorUserId } });
  if (!mentorProfile) return;
  await prisma.studentProfile.updateMany({
    where: { userId: { in: studentIds } },
    data: { mentorId: mentorProfile.id },
  });
}

async function notifyAdded(cohort: { name: string }, studentIds: string[]): Promise<void> {
  await Promise.all(
    studentIds.map((id) =>
      createNotification(
        id,
        'batch_assigned',
        `You were added to ${cohort.name}`,
        'Open My Batches to see your course, trainer, mentor and class content.'
      ).catch(() => undefined)
    )
  );
}

async function addStudentIds(
  cohort: Cohort,
  studentIds: string[],
  actorId: string
): Promise<{ added: string[]; alreadyMembers: number }> {
  const unique = [...new Set(studentIds)];
  const existing = await prisma.cohortMember.findMany({
    where: { cohortId: cohort.id, studentId: { in: unique } },
    select: { studentId: true },
  });
  const existingIds = new Set(existing.map((m) => m.studentId));
  const toAdd = unique.filter((id) => !existingIds.has(id));

  if (toAdd.length > 0) {
    await prisma.cohortMember.createMany({
      data: toAdd.map((studentId) => ({ cohortId: cohort.id, studentId, addedById: actorId })),
      skipDuplicates: true,
    });
    await enrollMembersInCourse(cohort.id, cohort.courseId, toAdd);
    await syncMemberMentor(cohort.mentorId, toAdd);
    await notifyAdded(cohort, toAdd);
  }

  return { added: toAdd, alreadyMembers: existingIds.size };
}

/** Student accounts for the given ids; non-Forge-Admins are pinned to the batch college. */
async function resolveStudents(
  ids: string[],
  cohort: Cohort,
  viewer: AuthenticatedUser
): Promise<string[]> {
  if (ids.length === 0) return [];
  const students = await prisma.user.findMany({
    where: {
      id: { in: ids },
      role: toPrismaEnum<PrismaRole>(Role.Student),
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
  if (input.mentorId) await syncMemberMentor(input.mentorId, memberIds);
  return getCohort(cohort.id, viewer);
}

// ---------------------------------------------------------------------------
// Mutations (Forge Admin: create / edit / delete)
// ---------------------------------------------------------------------------

export async function createCohort(
  input: CreateCohortInput,
  actor: AuthenticatedUser
): Promise<CohortView> {
  await assertCollege(input.collegeId);
  if (input.courseId) await assertCourse(input.courseId);
  if (input.trainerId) await assertRoleUser(input.trainerId, Role.Trainer, 'trainer');
  if (input.mentorId) await assertRoleUser(input.mentorId, Role.Mentor, 'mentor');

  const cohort = await prisma.cohort.create({
    data: {
      collegeId: input.collegeId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      startDate: new Date(input.startDate),
      endDate: new Date(input.endDate),
      courseId: input.courseId ?? null,
      trainerId: input.trainerId ?? null,
      mentorId: input.mentorId ?? null,
    },
  });

  if (input.studentIds && input.studentIds.length > 0) {
    const ids = await resolveStudents(input.studentIds, cohort, actor);
    await addStudentIds(cohort, ids, actor.userId);
  }

  return getCohort(cohort.id, actor);
}

export async function updateCohort(
  cohortId: string,
  input: UpdateCohortInput,
  actor: AuthenticatedUser
): Promise<CohortView> {
  const existing = await prisma.cohort.findUnique({
    where: { id: cohortId },
    include: { members: { select: { studentId: true } } },
  });
  if (!existing) throw new ApiError(404, 'Batch not found');

  if (input.collegeId) await assertCollege(input.collegeId);
  if (input.courseId) await assertCourse(input.courseId);
  if (input.trainerId) await assertRoleUser(input.trainerId, Role.Trainer, 'trainer');
  if (input.mentorId) await assertRoleUser(input.mentorId, Role.Mentor, 'mentor');

  const startDate = input.startDate ? new Date(input.startDate) : existing.startDate;
  const endDate = input.endDate ? new Date(input.endDate) : existing.endDate;
  if (endDate < startDate) throw new ApiError(400, 'End date must be on or after the start date');

  const updated = await prisma.cohort.update({
    where: { id: cohortId },
    data: {
      ...(input.name !== undefined && { name: input.name.trim() }),
      ...(input.description !== undefined && { description: input.description?.trim() || null }),
      ...(input.collegeId !== undefined && { collegeId: input.collegeId }),
      startDate,
      endDate,
      ...(input.courseId !== undefined && { courseId: input.courseId }),
      ...(input.trainerId !== undefined && { trainerId: input.trainerId }),
      ...(input.mentorId !== undefined && { mentorId: input.mentorId }),
    },
  });

  const memberIds = existing.members.map((m) => m.studentId);
  if (input.courseId && input.courseId !== existing.courseId) {
    await enrollMembersInCourse(updated.id, updated.courseId, memberIds);
  }
  if (input.mentorId && input.mentorId !== existing.mentorId) {
    await syncMemberMentor(updated.mentorId, memberIds);
  }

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
// Members (Forge Admin, the college's admin, or the batch trainer)
// ---------------------------------------------------------------------------

async function requireManageableCohort(
  cohortId: string,
  viewer: AuthenticatedUser
): Promise<CohortWithRelations> {
  const cohort = await requireVisibleCohort(cohortId, viewer);
  if (!canManageMembers(cohort, viewer)) {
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
  const ids = await resolveStudents(input.studentIds, cohort, viewer);
  const { added, alreadyMembers } = await addStudentIds(cohort, ids, viewer.userId);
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

  const invalid: CohortMembershipResultDto['invalid'] = [];
  const rowsByEmail = new Map<string, { name: string; email: string; row: number }>();
  input.rows.forEach((row, index) => {
    const email = row.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      invalid.push({ row: index + 2, value: row.email, reason: 'Not a valid email address' });
      return;
    }
    if (!rowsByEmail.has(email)) {
      rowsByEmail.set(email, { email, name: row.name?.trim() ?? '', row: index + 2 });
    }
  });

  const emails = [...rowsByEmail.keys()];
  const users = emails.length
    ? await prisma.user.findMany({
        where: { email: { in: emails, mode: 'insensitive' } },
        select: { id: true, email: true, role: true, collegeId: true },
      })
    : [];
  const userByEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]));

  const studentIds: string[] = [];
  const notFound: string[] = [];
  const created: CreatedStudentAccountDto[] = [];

  for (const [email, row] of rowsByEmail) {
    const user = userByEmail.get(email);
    if (user) {
      if (user.role !== 'student') {
        invalid.push({ row: row.row, value: email, reason: `Account is a ${user.role}, not a student` });
        continue;
      }
      if (viewer.role !== Role.ForgeAdmin && user.collegeId !== cohort.collegeId) {
        invalid.push({ row: row.row, value: email, reason: "Student is not at this batch's college" });
        continue;
      }
      studentIds.push(user.id);
      continue;
    }

    if (!input.createMissing) {
      notFound.push(email);
      continue;
    }
    if (!row.name) {
      invalid.push({ row: row.row, value: email, reason: 'Name is required to create a new student' });
      continue;
    }

    const temporaryPassword = generateTemporaryPassword();
    const newUser = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(temporaryPassword),
        role: toPrismaEnum<PrismaRole>(Role.Student),
        collegeId: cohort.collegeId,
        studentProfile: { create: { name: row.name, collegeId: cohort.collegeId } },
      },
    });
    studentIds.push(newUser.id);
    created.push({ name: row.name, email, temporaryPassword });
  }

  const { added, alreadyMembers } = await addStudentIds(cohort, studentIds, viewer.userId);
  return { added: added.length, alreadyMembers, created, notFound, invalid };
}

export async function removeMember(
  cohortId: string,
  studentId: string,
  viewer: AuthenticatedUser
): Promise<void> {
  await requireManageableCohort(cohortId, viewer);
  const result = await prisma.cohortMember.deleteMany({ where: { cohortId, studentId } });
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
