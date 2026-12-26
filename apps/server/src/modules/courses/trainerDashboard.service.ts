import { prisma } from '../../config/prisma.js';
import { ACCESS_GRANTING_ENROLLMENT_STATUSES } from './courseAccess.js';

export interface TrainerDashboardStats {
  studentsAssigned: number;
  coursesTeaching: number;
  sessionsToday: number;
  pendingGrading: number;
}

function todayRangeInAppTimezone(now: Date): { start: Date; end: Date } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const localMidnightAsUtc = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day));
  const start = new Date(localMidnightAsUtc - 5.5 * 60 * 60 * 1000);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export async function getTrainerDashboardStats(trainerId: string): Promise<TrainerDashboardStats> {
  const [assignedCourses, assignedBatches] = await Promise.all([
    prisma.course.findMany({ where: { trainerId }, select: { id: true } }),
    prisma.cohort.findMany({ where: { trainerId, courseId: { not: null } }, select: { id: true, courseId: true } }),
  ]);
  const teachingCourseIds = [...new Set(assignedCourses.map(({ id }) => id))];
  const managedCourseIds = [...new Set([
    ...teachingCourseIds,
    ...assignedBatches.map(({ courseId }) => courseId).filter((id): id is string => Boolean(id)),
  ])];
  const { start, end } = todayRangeInAppTimezone(new Date());

  const [directEnrollments, batchMembers, sessionsToday, pendingGrading] = await Promise.all([
    teachingCourseIds.length
      ? prisma.enrollment.findMany({
          where: { courseId: { in: teachingCourseIds }, status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] } },
          select: { studentId: true },
        })
      : Promise.resolve([]),
    assignedBatches.length
      ? prisma.cohortMember.findMany({
          where: { cohortId: { in: assignedBatches.map(({ id }) => id) } },
          select: { studentId: true, cohort: { select: { courseId: true } } },
        })
      : Promise.resolve([]),
    prisma.courseSession.count({
      where: { trainerId, scheduledDate: { gte: start, lt: end }, status: { in: ['scheduled', 'completed'] } },
    }),
    managedCourseIds.length
      ? prisma.assessmentSubmission.count({
          where: { status: 'submitted', assessment: { courseId: { in: managedCourseIds } } },
        })
      : Promise.resolve(0),
  ]);

  const batchStudentIds = [...new Set(batchMembers.map(({ studentId }) => studentId))];
  const batchCourseIds = [...new Set(batchMembers.map(({ cohort }) => cohort.courseId).filter((id): id is string => Boolean(id)))];
  const batchEnrollments = batchStudentIds.length && batchCourseIds.length
    ? await prisma.enrollment.findMany({
        where: {
          studentId: { in: batchStudentIds },
          courseId: { in: batchCourseIds },
          status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] },
        },
        select: { studentId: true, courseId: true },
      })
    : [];
  const validBatchPairs = new Set(batchEnrollments.map(({ studentId, courseId }) => `${studentId}:${courseId}`));
  const assignedBatchStudentIds = batchMembers
    .filter(({ studentId, cohort }) => Boolean(cohort.courseId && validBatchPairs.has(`${studentId}:${cohort.courseId}`)))
    .map(({ studentId }) => studentId);

  return {
    studentsAssigned: new Set([
      ...directEnrollments.map(({ studentId }) => studentId),
      ...assignedBatchStudentIds,
    ]).size,
    coursesTeaching: teachingCourseIds.length,
    sessionsToday,
    pendingGrading,
  };
}
