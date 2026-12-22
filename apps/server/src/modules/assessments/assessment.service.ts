import { Role } from '@forge-loom/shared-types';
import type {
  AssessmentSubmissionDto,
  ManagedAssessmentDto,
  StudentAssessmentDto,
} from '@forge-loom/shared-types';
import type { Assessment, AssessmentSubmission, Course } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import {
  ACCESS_GRANTING_ENROLLMENT_STATUSES,
  canViewCourse,
  requireCourse,
} from '../courses/courseAccess.js';
import { canManageCourseResources } from '../classResources/classResource.routes.js';
import { cohortIdsForStudent } from '../cohorts/cohort.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { loadNamedUsers } from '../users/displayName.js';
import { toAssessmentDto } from './assessment.mapper.js';
import type {
  CreateAssessmentInput,
  GradeInput,
  SubmitInput,
  UpdateAssessmentInput,
} from './assessment.validation.js';

async function requireManagedCourse(courseId: string, viewer: AuthenticatedUser): Promise<Course> {
  const course = await requireCourse(courseId);
  if (!(await canManageCourseResources(course, viewer))) {
    throw new ApiError(403, 'You do not have access to this course');
  }
  return course;
}

async function requireManagedAssessment(
  assessmentId: string,
  viewer: AuthenticatedUser
): Promise<Assessment & { course: Course }> {
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: { course: true },
  });
  if (!assessment) throw new ApiError(404, 'Assessment not found');
  if (!(await canManageCourseResources(assessment.course, viewer))) {
    throw new ApiError(403, 'You do not have access to this assessment');
  }
  return assessment;
}

async function assertCohortOnCourse(cohortId: string, courseId: string): Promise<void> {
  const cohort = await prisma.cohort.findUnique({ where: { id: cohortId } });
  if (!cohort || cohort.courseId !== courseId) {
    throw new ApiError(400, 'That batch is not running this course');
  }
}

export async function createAssessment(
  courseId: string,
  viewer: AuthenticatedUser,
  input: CreateAssessmentInput
): Promise<Assessment> {
  await requireManagedCourse(courseId, viewer);
  if (input.cohortId) await assertCohortOnCourse(input.cohortId, courseId);

  return prisma.assessment.create({
    data: {
      courseId,
      cohortId: input.cohortId ?? null,
      title: input.title,
      type: input.type,
      instructions: input.instructions || null,
      maxScore: input.maxScore,
      attachmentUrl: input.attachmentUrl || null,
      scheduledDate: new Date(input.scheduledDate),
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      createdById: viewer.userId,
    },
  });
}

export async function listAssessments(
  courseId: string,
  viewer: AuthenticatedUser
): Promise<Assessment[]> {
  const course = await requireCourse(courseId);
  const manages = await canManageCourseResources(course, viewer);
  if (!manages && !(await canViewCourse(course, viewer))) {
    throw new ApiError(404, 'Course not found');
  }

  // Students only see course-wide assessments and their own batches'.
  const cohortFilter =
    viewer.role === Role.Student
      ? { OR: [{ cohortId: null }, { cohortId: { in: await cohortIdsForStudent(viewer.userId) } }] }
      : {};
  return prisma.assessment.findMany({
    where: { courseId, ...cohortFilter },
    orderBy: { scheduledDate: 'asc' },
  });
}

export async function updateAssessment(
  assessmentId: string,
  viewer: AuthenticatedUser,
  input: UpdateAssessmentInput
): Promise<Assessment> {
  await requireManagedAssessment(assessmentId, viewer);
  return prisma.assessment.update({
    where: { id: assessmentId },
    data: {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.type !== undefined && { type: input.type }),
      ...(input.instructions !== undefined && { instructions: input.instructions || null }),
      ...(input.maxScore !== undefined && { maxScore: input.maxScore }),
      ...(input.attachmentUrl !== undefined && { attachmentUrl: input.attachmentUrl || null }),
      ...(input.scheduledDate !== undefined && { scheduledDate: new Date(input.scheduledDate) }),
      ...(input.dueDate !== undefined && {
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
      }),
    },
  });
}

export async function deleteAssessment(assessmentId: string, viewer: AuthenticatedUser) {
  await requireManagedAssessment(assessmentId, viewer);
  await prisma.assessment.delete({ where: { id: assessmentId } });
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

async function managedCourseIds(viewer: AuthenticatedUser): Promise<string[] | 'all'> {
  if (viewer.role === Role.ForgeAdmin) return 'all';
  if (viewer.role === Role.CourseAdmin) {
    const profile = await prisma.courseAdminProfile.findUnique({ where: { userId: viewer.userId } });
    if (!profile) return [];
    const rows = await prisma.course.findMany({ where: { createdBy: profile.id }, select: { id: true } });
    return rows.map((r) => r.id);
  }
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

/** Trainer / course admin / Super Admin: every assessment they manage, with counts. */
export async function listManagedAssessments(
  viewer: AuthenticatedUser
): Promise<ManagedAssessmentDto[]> {
  const ids = await managedCourseIds(viewer);
  const assessments = await prisma.assessment.findMany({
    where: ids === 'all' ? {} : { courseId: { in: ids } },
    include: {
      course: { select: { title: true } },
      cohort: { select: { name: true, _count: { select: { members: true } } } },
      submissions: { select: { status: true } },
    },
    orderBy: [{ dueDate: 'asc' }, { scheduledDate: 'asc' }],
  });

  const courseIds = [...new Set(assessments.map((a) => a.courseId))];
  const enrolled = courseIds.length
    ? await prisma.enrollment.groupBy({
        by: ['courseId'],
        where: { courseId: { in: courseIds }, status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] } },
        _count: { _all: true },
      })
    : [];
  const enrolledByCourse = new Map(enrolled.map((r) => [r.courseId, r._count._all]));

  return assessments.map((a) => {
    const submittedCount = a.submissions.length;
    const gradedCount = a.submissions.filter((s) => s.status === 'graded').length;
    return {
      ...toAssessmentDto(a),
      courseTitle: a.course.title,
      cohortName: a.cohort?.name ?? null,
      eligibleCount: a.cohort ? a.cohort._count.members : (enrolledByCourse.get(a.courseId) ?? 0),
      submittedCount,
      gradedCount,
      pendingGradingCount: submittedCount - gradedCount,
    };
  });
}

function toSubmissionDto(
  s: AssessmentSubmission,
  person: { name: string; email: string } | undefined
): AssessmentSubmissionDto {
  return {
    id: s.id,
    assessmentId: s.assessmentId,
    studentId: s.studentId,
    studentName: person?.name ?? 'Student',
    studentEmail: person?.email ?? '',
    responseUrl: s.responseUrl,
    notes: s.notes,
    status: s.status,
    score: s.score,
    feedback: s.feedback,
    submittedAt: s.submittedAt.toISOString(),
    gradedAt: s.gradedAt ? s.gradedAt.toISOString() : null,
  };
}

/** Student: assessments across their courses (and batches) with their submission. */
export async function listMyAssessments(studentId: string): Promise<StudentAssessmentDto[]> {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] } },
    select: { courseId: true },
  });
  const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
  const cohortIds = await cohortIdsForStudent(studentId);

  const assessments = await prisma.assessment.findMany({
    where: {
      courseId: { in: courseIds },
      OR: [{ cohortId: null }, { cohortId: { in: cohortIds } }],
    },
    include: {
      course: { select: { title: true } },
      cohort: { select: { name: true } },
      submissions: { where: { studentId } },
    },
    orderBy: [{ dueDate: 'asc' }, { scheduledDate: 'asc' }],
  });
  const me = (await loadNamedUsers([studentId])).get(studentId);

  return assessments.map((a) => ({
    ...toAssessmentDto(a),
    courseTitle: a.course.title,
    cohortName: a.cohort?.name ?? null,
    submission: a.submissions[0] ? toSubmissionDto(a.submissions[0], me) : null,
  }));
}

export async function listSubmissions(
  assessmentId: string,
  viewer: AuthenticatedUser
): Promise<AssessmentSubmissionDto[]> {
  await requireManagedAssessment(assessmentId, viewer);
  const rows = await prisma.assessmentSubmission.findMany({
    where: { assessmentId },
    orderBy: { submittedAt: 'desc' },
  });
  const names = await loadNamedUsers(rows.map((r) => r.studentId));
  return rows.map((r) => toSubmissionDto(r, names.get(r.studentId)));
}

export async function submit(
  assessmentId: string,
  studentId: string,
  input: SubmitInput
): Promise<AssessmentSubmissionDto> {
  const assessment = await prisma.assessment.findUnique({ where: { id: assessmentId } });
  if (!assessment) throw new ApiError(404, 'Assessment not found');

  const enrolled = await prisma.enrollment.count({
    where: {
      studentId,
      courseId: assessment.courseId,
      status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] },
    },
  });
  if (enrolled === 0) throw new ApiError(403, 'You are not enrolled in this course');
  if (assessment.cohortId) {
    const member = await prisma.cohortMember.count({
      where: { cohortId: assessment.cohortId, studentId },
    });
    if (member === 0) throw new ApiError(403, 'This assessment is for another batch');
  }

  const existing = await prisma.assessmentSubmission.findUnique({
    where: { assessmentId_studentId: { assessmentId, studentId } },
  });
  if (existing?.status === 'graded') {
    throw new ApiError(409, 'This submission has already been graded');
  }

  const row = await prisma.assessmentSubmission.upsert({
    where: { assessmentId_studentId: { assessmentId, studentId } },
    create: {
      assessmentId,
      studentId,
      responseUrl: input.responseUrl || null,
      notes: input.notes || null,
    },
    update: {
      responseUrl: input.responseUrl || null,
      notes: input.notes || null,
      submittedAt: new Date(),
    },
  });
  const me = (await loadNamedUsers([studentId])).get(studentId);
  return toSubmissionDto(row, me);
}

export async function grade(
  assessmentId: string,
  submissionId: string,
  viewer: AuthenticatedUser,
  input: GradeInput
): Promise<AssessmentSubmissionDto> {
  const assessment = await requireManagedAssessment(assessmentId, viewer);
  const submission = await prisma.assessmentSubmission.findFirst({
    where: { id: submissionId, assessmentId },
  });
  if (!submission) throw new ApiError(404, 'Submission not found');
  if (input.score > assessment.maxScore) {
    throw new ApiError(400, `Score cannot be more than ${assessment.maxScore}`);
  }

  const row = await prisma.assessmentSubmission.update({
    where: { id: submissionId },
    data: {
      score: input.score,
      feedback: input.feedback || null,
      status: 'graded',
      gradedAt: new Date(),
      gradedById: viewer.userId,
    },
  });

  await createNotification(
    submission.studentId,
    'assessment_graded',
    `Graded: ${assessment.title}`,
    `You scored ${input.score}/${assessment.maxScore} in ${assessment.course.title}.`
  ).catch(() => undefined);

  const names = await loadNamedUsers([row.studentId]);
  return toSubmissionDto(row, names.get(row.studentId));
}
