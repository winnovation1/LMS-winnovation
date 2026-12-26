import { Role, type CourseAdminDashboardStatsDto } from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { ApiError } from '../../utils/ApiError.js';
import { ACCESS_GRANTING_ENROLLMENT_STATUSES } from './courseAccess.js';
import { countsAsLessonDone } from '../progress/courseCompletion.js';

type ProgressCourse = {
  id: string;
  deliveryMode: 'online' | 'offline';
  syllabus: { dayNumber: number; youtubeVideoId: string | null }[];
};

const EMPTY_STATS: CourseAdminDashboardStatsDto = {
  courses: 0,
  activeBatches: 0,
  studentsEnrolled: 0,
  completionPercent: 0,
  toGrade: 0,
  completedClasses: 0,
  scheduledClasses: 0,
  classAssignments: 0,
  classSubmissions: 0,
  classWorkToGrade: 0,
};

export async function getCourseAdminDashboardStats(
  viewer: AuthenticatedUser
): Promise<CourseAdminDashboardStatsDto> {
  if (viewer.role !== Role.CourseAdmin) {
    throw new ApiError(403, 'Only Course Admins can view these dashboard statistics');
  }
  const profile = await prisma.courseAdminProfile.findUnique({
    where: { userId: viewer.userId },
    select: { id: true },
  });
  if (!profile) throw new ApiError(403, 'Course Admin profile not found');

  const courses = await prisma.course.findMany({
    where: { createdBy: profile.id },
    select: {
      id: true,
      deliveryMode: true,
      syllabus: { select: { dayNumber: true, youtubeVideoId: true } },
    },
  });
  if (courses.length === 0) return { ...EMPTY_STATS };

  const courseIds = courses.map(({ id }) => id);
  const now = new Date();
  const [activeBatches, completedClasses, scheduledClasses, toGrade, classAssignments, classSubmissions, classWorkToGrade, enrollmentRows] = await Promise.all([
    prisma.cohort.count({
      where: {
        course: { createdBy: profile.id },
        status: 'active',
        startDate: { lte: now },
        endDate: { gte: now },
      },
    }),
    prisma.courseSession.count({ where: { courseId: { in: courseIds }, status: 'completed' } }),
    prisma.courseSession.count({
      where: { courseId: { in: courseIds }, status: 'scheduled', scheduledDate: { gt: now } },
    }),
    prisma.assessmentSubmission.count({
      where: { status: 'submitted', assessment: { courseId: { in: courseIds } } },
    }),
    prisma.assessment.count({
      where: { courseId: { in: courseIds }, type: 'assignment', courseSessionId: { not: null } },
    }),
    prisma.assessmentSubmission.count({
      where: {
        status: { in: ['submitted', 'graded'] },
        assessment: { courseId: { in: courseIds }, type: 'assignment', courseSessionId: { not: null } },
      },
    }),
    prisma.assessmentSubmission.count({
      where: {
        status: 'submitted',
        assessment: { courseId: { in: courseIds }, type: 'assignment', courseSessionId: { not: null } },
      },
    }),
    prisma.enrollment.findMany({
      where: { courseId: { in: courseIds }, status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] } },
      select: { courseId: true, studentId: true },
    }),
  ]);

  const enrollmentKeys = new Set(enrollmentRows.map(({ courseId, studentId }) => `${courseId}:${studentId}`));
  const studentIds = [...new Set(enrollmentRows.map(({ studentId }) => studentId))];
  const enrollmentKeysByCourse = new Map<string, string[]>();
  for (const { courseId, studentId } of enrollmentRows) {
    const key = `${courseId}:${studentId}`;
    const keys = enrollmentKeysByCourse.get(courseId) ?? [];
    if (!keys.includes(key)) keys.push(key);
    enrollmentKeysByCourse.set(courseId, keys);
  }
  const onlineCourses = courses.filter((course) => course.deliveryMode === 'online');
  const offlineCourses = courses.filter((course) => course.deliveryMode === 'offline');
  const progressByEnrollment = new Map<string, number>();

  if (onlineCourses.length && studentIds.length) {
    const courseIdsOnline = onlineCourses.map(({ id }) => id);
    const progressRows = await prisma.videoProgress.findMany({
      where: { courseId: { in: courseIdsOnline }, studentId: { in: studentIds }, completed: true },
      select: { courseId: true, studentId: true, dayNumber: true, completed: true, durationSeconds: true },
    });
    const syllabusByCourse = new Map(
      onlineCourses.map((course) => [course.id, new Map(course.syllabus.map((day) => [day.dayNumber, day]))])
    );
    const completedByEnrollment = new Map<string, number>();
    for (const row of progressRows) {
      const key = `${row.courseId}:${row.studentId}`;
      if (!enrollmentKeys.has(key)) continue;
      const day = syllabusByCourse.get(row.courseId)?.get(row.dayNumber);
      if (day && countsAsLessonDone(day, row)) {
        completedByEnrollment.set(key, (completedByEnrollment.get(key) ?? 0) + 1);
      }
    }
    for (const course of onlineCourses) {
      for (const key of enrollmentKeysByCourse.get(course.id) ?? []) {
        const total = course.syllabus.length;
        const completed = Math.min(completedByEnrollment.get(key) ?? 0, total);
        progressByEnrollment.set(key, total > 0 ? Math.floor((completed / total) * 100) : 0);
      }
    }
  }

  if (offlineCourses.length && studentIds.length) {
    const offlineCourseIds = offlineCourses.map(({ id }) => id);
    const sessions = await prisma.courseSession.findMany({
      where: { courseId: { in: offlineCourseIds } },
      select: { id: true, courseId: true, status: true },
    });
    const heldSessionIds = sessions.filter(({ status }) => status === 'completed').map(({ id }) => id);
    const attendance = heldSessionIds.length
      ? await prisma.attendanceRecord.findMany({
          where: {
            sessionId: { in: heldSessionIds },
            studentId: { in: studentIds },
            status: { in: ['present', 'excused'] },
          },
          select: { sessionId: true, studentId: true },
        })
      : [];
    const sessionCourse = new Map(sessions.map(({ id, courseId }) => [id, courseId]));
    const attendedByEnrollment = new Map<string, number>();
    for (const record of attendance) {
      const courseId = sessionCourse.get(record.sessionId);
      if (!courseId) continue;
      const key = `${courseId}:${record.studentId}`;
      if (enrollmentKeys.has(key)) attendedByEnrollment.set(key, (attendedByEnrollment.get(key) ?? 0) + 1);
    }
    for (const course of offlineCourses) {
      const courseSessions = sessions.filter((session) => session.courseId === course.id);
      const heldCount = courseSessions.filter((session) => session.status === 'completed').length;
      const total = course.syllabus.length;
      for (const key of enrollmentKeysByCourse.get(course.id) ?? []) {
        const attended = Math.min(attendedByEnrollment.get(key) ?? 0, heldCount);
        // Match courseCompletion.completionFrom(): its displayed percentage
        // is syllabus progress; certificate eligibility uses attendance separately.
        progressByEnrollment.set(key, total > 0 ? Math.floor((attended / total) * 100) : 0);
      }
    }
  }

  const completionPercent = enrollmentKeys.size
    ? Math.round([...enrollmentKeys].reduce((sum, key) => sum + (progressByEnrollment.get(key) ?? 0), 0) / enrollmentKeys.size)
    : 0;
  return {
    courses: courses.length,
    activeBatches,
    studentsEnrolled: studentIds.length,
    completionPercent,
    toGrade,
    completedClasses,
    scheduledClasses,
    classAssignments,
    classSubmissions,
    classWorkToGrade,
  };
}
