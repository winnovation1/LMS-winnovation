import type {
  CollegeAssignmentDto,
  CollegeAssignmentSummaryDto,
} from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { loadNamedUsers } from '../users/displayName.js';

const ACCESS = ['active', 'completed'] as const;

async function loadAssignmentContext(collegeId: string, requestedCourseId?: string) {
  const [students, cohorts] = await Promise.all([
    prisma.user.findMany({
      where: { collegeId, role: 'student' },
      select: { id: true },
    }),
    prisma.cohort.findMany({
      where: { collegeId },
      select: { id: true, name: true, courseId: true },
    }),
  ]);
  const studentIds = students.map((student) => student.id);
  const enrollments = studentIds.length
    ? await prisma.enrollment.findMany({
        where: { studentId: { in: studentIds }, status: { in: [...ACCESS] } },
        select: { studentId: true, courseId: true },
      })
    : [];

  const courseStudents = new Map<string, Set<string>>();
  for (const enrollment of enrollments) {
    const enrolled = courseStudents.get(enrollment.courseId) ?? new Set<string>();
    enrolled.add(enrollment.studentId);
    courseStudents.set(enrollment.courseId, enrolled);
  }

  const courseIds = [
    ...new Set([
      ...courseStudents.keys(),
      ...cohorts.flatMap((cohort) => (cohort.courseId ? [cohort.courseId] : [])),
    ]),
  ];
  if (requestedCourseId && !courseIds.includes(requestedCourseId)) {
    throw new ApiError(404, 'Course assignments not found');
  }

  const cohortIds = cohorts.map((cohort) => cohort.id);
  const selectedCourseIds = requestedCourseId ? [requestedCourseId] : courseIds;
  const [courseRows, memberships, assessments] = await Promise.all([
    selectedCourseIds.length
      ? prisma.course.findMany({
          where: { id: { in: selectedCourseIds } },
          select: { id: true, title: true, trainerId: true },
        })
      : Promise.resolve([]),
    studentIds.length && cohortIds.length
      ? prisma.cohortMember.findMany({
          where: { studentId: { in: studentIds }, cohortId: { in: cohortIds } },
          select: { studentId: true, cohortId: true },
        })
      : Promise.resolve([]),
    selectedCourseIds.length
      ? prisma.assessment.findMany({
          where: {
            courseId: { in: selectedCourseIds },
            type: 'assignment',
            OR: [
              { cohortId: null },
              ...(cohortIds.length ? [{ cohortId: { in: cohortIds } }] : []),
            ],
          },
          include: {
            submissions: {
              where: { studentId: { in: studentIds } },
              select: {
                id: true,
                studentId: true,
                responseUrl: true,
                notes: true,
                status: true,
                score: true,
                feedback: true,
                submittedAt: true,
                gradedAt: true,
              },
            },
          },
          orderBy: [{ dueDate: 'asc' }, { scheduledDate: 'asc' }],
        })
      : Promise.resolve([]),
  ]);

  const courseById = new Map(courseRows.map((course) => [course.id, course]));
  const cohortById = new Map(cohorts.map((cohort) => [cohort.id, cohort]));
  const studentsByCohort = new Map<string, Set<string>>();
  for (const membership of memberships) {
    const members = studentsByCohort.get(membership.cohortId) ?? new Set<string>();
    members.add(membership.studentId);
    studentsByCohort.set(membership.cohortId, members);
  }

  const validAssessments = assessments.filter((assessment) => {
    if (!assessment.cohortId) return true;
    const cohort = cohortById.get(assessment.cohortId);
    return Boolean(cohort && (!cohort.courseId || cohort.courseId === assessment.courseId));
  });

  return {
    courseById,
    courseStudents,
    cohortById,
    studentsByCohort,
    assessments: validAssessments,
  };
}

function eligibleStudentIds(
  assessment: { courseId: string; cohortId: string | null },
  context: Awaited<ReturnType<typeof loadAssignmentContext>>
): string[] {
  const enrolled = context.courseStudents.get(assessment.courseId) ?? new Set<string>();
  if (!assessment.cohortId) return [...enrolled].sort();

  const members = context.studentsByCohort.get(assessment.cohortId) ?? new Set<string>();
  return [...enrolled].filter((studentId) => members.has(studentId)).sort();
}

export async function listCollegeAssignmentSummaries(
  collegeId: string
): Promise<CollegeAssignmentSummaryDto[]> {
  const context = await loadAssignmentContext(collegeId);
  const totals = new Map<string, CollegeAssignmentSummaryDto>();

  for (const assessment of context.assessments) {
    const eligible = new Set(eligibleStudentIds(assessment, context));
    const submitted = assessment.submissions.filter((row) => eligible.has(row.studentId)).length;
    const summary = totals.get(assessment.courseId) ?? {
      courseId: assessment.courseId,
      assignmentCount: 0,
      submittedCount: 0,
      pendingCount: 0,
    };
    summary.assignmentCount += 1;
    summary.submittedCount += submitted;
    summary.pendingCount += eligible.size - submitted;
    totals.set(assessment.courseId, summary);
  }

  return [...totals.values()].sort((a, b) => a.courseId.localeCompare(b.courseId));
}

export async function listCollegeCourseAssignments(
  collegeId: string,
  courseId: string
): Promise<CollegeAssignmentDto[]> {
  const context = await loadAssignmentContext(collegeId, courseId);
  const userIds = new Set<string>();

  for (const assessment of context.assessments) {
    eligibleStudentIds(assessment, context).forEach((studentId) => userIds.add(studentId));
    if (assessment.createdById) userIds.add(assessment.createdById);
  }
  const course = context.courseById.get(courseId);
  if (course?.trainerId) userIds.add(course.trainerId);
  const names = await loadNamedUsers([...userIds]);

  return context.assessments.map((assessment) => {
    const eligible = eligibleStudentIds(assessment, context);
    const eligibleSet = new Set(eligible);
    const submissions = new Map(
      assessment.submissions
        .filter((submission) => eligibleSet.has(submission.studentId))
        .map((submission) => [submission.studentId, submission])
    );
    const students = eligible.map((studentId) => {
      const person = names.get(studentId);
      const submission = submissions.get(studentId);
      return {
        studentId,
        name: person?.name ?? 'Student',
        email: person?.email ?? '',
        submission: submission
          ? {
              id: submission.id,
              status: submission.status,
              score: submission.score,
              feedback: submission.feedback,
              responseUrl: submission.responseUrl,
              notes: submission.notes,
              submittedAt: submission.submittedAt.toISOString(),
              gradedAt: submission.gradedAt?.toISOString() ?? null,
            }
          : null,
      };
    });
    const submittedCount = students.filter((student) => student.submission).length;
    const gradedCount = students.filter((student) => student.submission?.status === 'graded').length;
    const trainerId = assessment.createdById ?? course?.trainerId;

    return {
      id: assessment.id,
      title: assessment.title,
      instructions: assessment.instructions,
      attachmentUrl: assessment.attachmentUrl,
      createdAt: assessment.createdAt.toISOString(),
      dueDate: assessment.dueDate?.toISOString() ?? null,
      maxScore: assessment.maxScore,
      cohortName: assessment.cohortId
        ? context.cohortById.get(assessment.cohortId)?.name ?? null
        : null,
      trainerName: trainerId ? names.get(trainerId)?.name ?? null : null,
      assignedCount: students.length,
      submittedCount,
      pendingCount: students.length - submittedCount,
      gradedCount,
      pendingEvaluationCount: submittedCount - gradedCount,
      students,
    };
  });
}
