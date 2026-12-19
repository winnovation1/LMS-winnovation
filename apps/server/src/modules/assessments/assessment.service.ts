import { Role } from '@forge-loom/shared-types';
import type {
  AssessmentSubmissionDto,
  ManagedAssessmentDto,
  StudentAssessmentDto,
} from '@forge-loom/shared-types';
import { Prisma, type Assessment, type AssessmentSubmission, type Course } from '@prisma/client';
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
import { isCloudinaryPdfUrl } from '../uploads/pdfValidation.js';
import { env } from '../../config/env.js';
import { toAssessmentDto } from './assessment.mapper.js';
import type {
  CreateClassQuizInput,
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
  const course = await requireManagedCourse(courseId, viewer);
  if (input.cohortId) await assertCohortOnCourse(input.cohortId, courseId);

  let scheduledDate = new Date(input.scheduledDate);
  let recipientIds: string[] = [];
  let sessionId: string | null = null;
  let classTitle: string | null = null;
  if (input.courseSessionId) {
    const session = await prisma.courseSession.findUnique({
      where: { id: input.courseSessionId },
      select: { id: true, courseId: true, endsAt: true, status: true, title: true, dayNumber: true },
    });
    if (!session || session.courseId !== courseId) {
      throw new ApiError(400, 'The class must belong to this course');
    }
    if (session.status === 'cancelled') throw new ApiError(400, 'Cannot publish work for a cancelled class');
    if (!session.endsAt || session.endsAt > new Date()) {
      throw new ApiError(400, 'The class end time must have passed before publishing class work');
    }
    if (input.type !== 'assignment') {
      throw new ApiError(400, 'Class-linked written work must be an assignment');
    }
    if (!input.attachmentUrl || !isCloudinaryPdfUrl(input.attachmentUrl, env.cloudinary.cloudName)) {
      throw new ApiError(400, 'Upload the question paper as a PDF before publishing');
    }
    if (!input.dueDate || new Date(input.dueDate) <= new Date()) {
      throw new ApiError(400, 'Set a future due date for the class assignment');
    }
    scheduledDate = session.endsAt;
    sessionId = session.id;
    classTitle = session.title?.trim() || `Day ${session.dayNumber}`;

    const [enrollments, members] = await Promise.all([
      prisma.enrollment.findMany({
        where: { courseId, status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] } },
        select: { studentId: true },
      }),
      prisma.cohortMember.findMany({
        where: {
          cohort: {
            courseId,
            ...(input.cohortId ? { id: input.cohortId } : {}),
          },
        },
        select: { studentId: true },
      }),
    ]);
    recipientIds = [...new Set([...enrollments, ...members].map(({ studentId }) => studentId))];
    if (input.cohortId) {
      recipientIds = members.map(({ studentId }) => studentId);
    }
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const assessment = await tx.assessment.create({
        data: {
          courseId,
          courseSessionId: sessionId,
          cohortId: input.cohortId ?? null,
          title: input.title,
          type: input.type,
          instructions: input.instructions || null,
          maxScore: input.maxScore,
          attachmentUrl: input.attachmentUrl || null,
          scheduledDate,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          createdById: viewer.userId,
        },
      });
      if (sessionId && recipientIds.length) {
        await tx.notification.createMany({
          data: recipientIds.map((userId) => ({
            userId,
            type: 'resource_shared' as const,
            title: `New class assignment: ${assessment.title}`,
            body: `A question paper is available for ${course.title} · ${classTitle}. Due ${new Date(input.dueDate!).toLocaleString()}.`,
          })),
        });
      }
      return assessment;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ApiError(409, 'Class work has already been published for this class');
    }
    throw error;
  }
}

export async function createClassQuiz(
  sessionId: string,
  viewer: AuthenticatedUser,
  input: CreateClassQuizInput
): Promise<Assessment> {
  const session = await prisma.courseSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      courseId: true,
      dayNumber: true,
      title: true,
      scheduledDate: true,
      endsAt: true,
      status: true,
    },
  });
  if (!session) throw new ApiError(404, 'Class not found');
  await requireManagedCourse(session.courseId, viewer);
  if (session.status === 'cancelled') {
    throw new ApiError(400, 'A quiz cannot be published for a cancelled class');
  }
  if (!session.endsAt || session.endsAt > new Date()) {
    throw new ApiError(400, 'The class end time must have passed before publishing its quiz');
  }

  try {
    return await prisma.assessment.create({
      data: {
        courseId: session.courseId,
        courseSessionId: session.id,
        title: input.title ?? `${session.title?.trim() || `Day ${session.dayNumber}`} Daily Quiz`,
        type: 'quiz',
        instructions: input.instructions || null,
        maxScore: 5,
        scheduledDate: session.scheduledDate,
        dueDate: null,
        createdById: viewer.userId,
        questions: {
          create: input.questions.map((question, index) => ({
            position: index + 1,
            prompt: question.prompt,
            options: question.options,
            correctOption: question.correctOption,
          })),
        },
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ApiError(409, 'A quiz has already been published for this class');
    }
    throw error;
  }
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
  const assessment = await requireManagedAssessment(assessmentId, viewer);
  if (assessment.courseSessionId) {
    throw new ApiError(400, 'Published class-linked assessments cannot be edited');
  }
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
  const assessment = await requireManagedAssessment(assessmentId, viewer);
  if (assessment.courseSessionId) {
    throw new ApiError(400, 'Published class-linked assessments cannot be deleted');
  }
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
    where: {
      ...(ids === 'all' ? {} : { courseId: { in: ids } }),
    },
    include: {
      course: { select: { title: true } },
      courseSession: { select: { title: true, dayNumber: true } },
      cohort: { select: { name: true, _count: { select: { members: true } } } },
      submissions: { select: { status: true } },
    },
    orderBy: [{ dueDate: 'asc' }, { scheduledDate: 'asc' }],
  });

  const courseIds = [...new Set(assessments.map((a) => a.courseId))];
  const [enrollments, members] = courseIds.length
    ? await Promise.all([
        prisma.enrollment.findMany({
          where: { courseId: { in: courseIds }, status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] } },
          select: { courseId: true, studentId: true },
        }),
        prisma.cohortMember.findMany({
          where: { cohort: { courseId: { in: courseIds } } },
          select: { studentId: true, cohort: { select: { courseId: true } } },
        }),
      ])
    : [[], []];
  const eligibleByCourse = new Map<string, Set<string>>();
  for (const row of enrollments) {
    const idsForCourse = eligibleByCourse.get(row.courseId) ?? new Set<string>();
    idsForCourse.add(row.studentId);
    eligibleByCourse.set(row.courseId, idsForCourse);
  }
  for (const row of members) {
    const courseId = row.cohort.courseId;
    if (!courseId) continue;
    const idsForCourse = eligibleByCourse.get(courseId) ?? new Set<string>();
    idsForCourse.add(row.studentId);
    eligibleByCourse.set(courseId, idsForCourse);
  }

  return assessments.map((a) => {
    const submittedCount = a.submissions.length;
    const gradedCount = a.submissions.filter((s) => s.status === 'graded').length;
    return {
      ...toAssessmentDto(a),
      courseTitle: a.course.title,
      cohortName: a.cohort?.name ?? null,
      courseSessionTitle: a.courseSession?.title ?? null,
      courseSessionDayNumber: a.courseSession?.dayNumber ?? null,
      eligibleCount: a.cohort
        ? a.cohort._count.members
        : (eligibleByCourse.get(a.courseId)?.size ?? 0),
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
  const memberships = await prisma.cohortMember.findMany({
    where: { studentId, cohort: { courseId: { not: null } } },
    select: { cohort: { select: { courseId: true } } },
  });
  const courseIds = [
    ...new Set([
      ...enrollments.map((e) => e.courseId),
      ...memberships.map((m) => m.cohort.courseId).filter((id): id is string => Boolean(id)),
    ]),
  ];
  const cohortIds = await cohortIdsForStudent(studentId);

  const assessments = await prisma.assessment.findMany({
    where: {
      courseId: { in: courseIds },
      OR: [{ cohortId: null }, { cohortId: { in: cohortIds } }],
    },
    include: {
      course: { select: { title: true } },
      courseSession: { select: { title: true } },
      cohort: { select: { name: true } },
      submissions: { where: { studentId } },
      questions: { orderBy: { position: 'asc' } },
    },
    orderBy: [{ dueDate: 'asc' }, { scheduledDate: 'asc' }],
  });
  const me = (await loadNamedUsers([studentId])).get(studentId);

  return assessments.map((a) => ({
    ...toAssessmentDto(a),
    courseTitle: a.course.title,
    cohortName: a.cohort?.name ?? null,
    courseSessionTitle: a.courseSession?.title ?? null,
    submission: a.submissions[0] ? toSubmissionDto(a.submissions[0], me) : null,
    questions: a.courseSessionId && a.type === 'quiz'
      ? a.questions.map((question) => ({
          id: question.id,
          position: question.position,
          prompt: question.prompt,
          options: question.options,
        }))
      : null,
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
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: { questions: { orderBy: { position: 'asc' } } },
  });
  if (!assessment) throw new ApiError(404, 'Assessment not found');

  const enrolled = await prisma.enrollment.count({
    where: {
      studentId,
      courseId: assessment.courseId,
      status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] },
    },
  });
  const courseMemberCount = await prisma.cohortMember.count({
    where: { studentId, cohort: { courseId: assessment.courseId } },
  });
  if (enrolled === 0 && courseMemberCount === 0) {
    throw new ApiError(403, 'You are not enrolled or assigned to this course');
  }
  if (assessment.cohortId) {
    const member = await prisma.cohortMember.count({
      where: { cohortId: assessment.cohortId, studentId },
    });
    if (member === 0) throw new ApiError(403, 'This assessment is for another batch');
  }

  if (assessment.courseSessionId && assessment.type === 'quiz') {
    if (!input.answers) {
      throw new ApiError(400, 'Select an answer for each of the five quiz questions');
    }
    if (assessment.questions.length !== 5) {
      throw new ApiError(409, 'This class quiz is not configured correctly');
    }
    const existing = await prisma.assessmentSubmission.findUnique({
      where: { assessmentId_studentId: { assessmentId, studentId } },
    });
    if (existing) {
      throw new ApiError(409, 'You have already submitted this class quiz');
    }

    const score = assessment.questions.reduce(
      (total, question, index) =>
        total + (question.correctOption === input.answers?.[index] ? 1 : 0),
      0
    );
    try {
      const row = await prisma.assessmentSubmission.create({
        data: {
          assessmentId,
          studentId,
          answers: input.answers,
          score,
          status: 'graded',
          gradedAt: new Date(),
        },
      });
      const me = (await loadNamedUsers([studentId])).get(studentId);
      return toSubmissionDto(row, me);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiError(409, 'You have already submitted this class quiz');
      }
      throw error;
    }
  }
  if (input.answers) {
    throw new ApiError(400, 'MCQ answers are only accepted for class quizzes');
  }
  if (assessment.courseSessionId && (!assessment.dueDate || assessment.dueDate < new Date())) {
    throw new ApiError(400, 'The due date for this class assignment has passed');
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
  if (assessment.courseSessionId && assessment.type === 'quiz') {
    throw new ApiError(400, 'Class quizzes are scored automatically');
  }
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
