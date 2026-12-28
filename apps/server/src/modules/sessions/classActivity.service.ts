import { Role } from '@forge-loom/shared-types';
import type {
  CourseActivitySessionDto,
  CourseClassActivityDto,
  CourseClassActivitySummaryDto,
  StudentCourseClassroomDto,
} from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { ApiError } from '../../utils/ApiError.js';
import { canManageCourseResources } from '../classResources/classResource.routes.js';
import { requireCourse } from '../courses/courseAccess.js';
import { loadNamedUsers } from '../users/displayName.js';
import { toSessionDto } from './session.mapper.js';

const ACCESS = ['active', 'completed'] as const;

export async function listStudentClassroom(studentId: string): Promise<StudentCourseClassroomDto[]> {
  const [enrollments, memberships] = await Promise.all([
    prisma.enrollment.findMany({
      where: { studentId, status: { in: [...ACCESS] } },
      select: { course: { select: { id: true, title: true } } },
    }),
    prisma.cohortMember.findMany({
      where: { studentId, cohort: { courseId: { not: null } } },
      select: { cohort: { select: { id: true, name: true, course: { select: { id: true, title: true } } } } },
    }),
  ]);
  const courses = new Map(enrollments.map(({ course }) => [course.id, course]));
  const cohortNames = new Map<string, Set<string>>();
  for (const { cohort } of memberships) {
    if (!cohort.course) continue;
    courses.set(cohort.course.id, cohort.course);
    const names = cohortNames.get(cohort.course.id) ?? new Set<string>();
    names.add(cohort.name);
    cohortNames.set(cohort.course.id, names);
  }
  const courseIds = [...courses.keys()];
  if (courseIds.length === 0) return [];

  const cohortIds = memberships.map(({ cohort }) => cohort.id);
  const sessions = await prisma.courseSession.findMany({
    where: {
      courseId: { in: courseIds },
      OR: [{ cohortId: null }, { cohortId: { in: cohortIds } }],
    },
    include: { cohort: { select: { name: true } } },
    orderBy: [{ scheduledDate: 'asc' }, { dayNumber: 'asc' }],
  });
  const records = sessions.length
    ? await prisma.attendanceRecord.findMany({
        where: { studentId, sessionId: { in: sessions.map(({ id }) => id) } },
      })
    : [];
  const recordBySession = new Map(records.map((record) => [record.sessionId, record]));

  return courseIds
    .map((courseId): StudentCourseClassroomDto => {
      const course = courses.get(courseId)!;
      const courseSessions = sessions.filter((session) => session.courseId === courseId);
      let present = 0;
      let absent = 0;
      let excused = 0;
      let notMarked = 0;
      for (const session of courseSessions) {
        if (session.status === 'cancelled') continue;
        const status = recordBySession.get(session.id)?.status;
        if (status === 'present') present += 1;
        else if (status === 'absent') absent += 1;
        else if (status === 'excused') excused += 1;
        else notMarked += 1;
      }
      const counted = present + absent;
      return {
        courseId,
        courseTitle: course.title,
        batchNames: [...(cohortNames.get(courseId) ?? [])].sort(),
        sessions: courseSessions.map((session) => {
          const record = recordBySession.get(session.id);
          return {
            session: { ...toSessionDto(session), batchName: session.cohort?.name ?? null },
            status: record?.status ?? null,
            markedAt: record?.markedAt.toISOString() ?? null,
          };
        }),
        attendance: {
          sessionsHeld: courseSessions.filter((session) => session.status === 'completed').length,
          present,
          absent,
          excused,
          notMarked,
          attendancePercent: counted ? Math.round((present / counted) * 100) : null,
        },
      };
    })
    .sort((a, b) => a.courseTitle.localeCompare(b.courseTitle));
}

async function managedCourseIds(viewer: AuthenticatedUser, courseId?: string): Promise<string[]> {
  if (courseId) {
    const course = await requireCourse(courseId);
    if (!(await canManageCourseResources(course, viewer))) {
      throw new ApiError(403, 'You do not have access to this course');
    }
    return [courseId];
  }

  if (viewer.role === Role.ForgeAdmin) {
    const courses = await prisma.course.findMany({ select: { id: true } });
    return courses.map(({ id }) => id);
  }
  if (viewer.role === Role.CourseAdmin) {
    const profile = await prisma.courseAdminProfile.findUnique({
      where: { userId: viewer.userId },
      select: { id: true },
    });
    if (!profile) return [];
    const courses = await prisma.course.findMany({
      where: { createdBy: profile.id },
      select: { id: true },
    });
    return courses.map(({ id }) => id);
  }
  if (viewer.role === Role.Trainer) {
    const courses = await prisma.course.findMany({
      where: {
        OR: [
          { trainerId: viewer.userId },
          { cohorts: { some: { trainerId: viewer.userId } } },
        ],
      },
      select: { id: true },
    });
    return courses.map(({ id }) => id);
  }
  throw new ApiError(403, 'You do not have access to class activity');
}

export async function listCourseClassActivity(
  viewer: AuthenticatedUser,
  courseId?: string
): Promise<CourseClassActivitySummaryDto> {
  const courseIds = await managedCourseIds(viewer, courseId);
  const courses = courseIds.length
    ? await prisma.course.findMany({
        where: { id: { in: courseIds } },
        select: {
          id: true,
          title: true,
          sessions: {
            where: viewer.role === Role.Trainer ? { trainerId: viewer.userId } : undefined,
            orderBy: [{ scheduledDate: 'asc' }, { dayNumber: 'asc' }],
            include: {
              cohort: { select: { name: true } },
              attendanceRecords: {
                select: { studentId: true, status: true, markedAt: true },
              },
              assessments: {
                where: { type: 'assignment' },
                include: { submissions: { select: { status: true } } },
              },
            },
          },
        },
        orderBy: { title: 'asc' },
      })
    : [];
  const studentIds = [
    ...new Set(
      courses.flatMap((course) =>
        course.sessions.flatMap((session) =>
          session.attendanceRecords.map(({ studentId }) => studentId)
        )
      )
    ),
  ];
  const names = await loadNamedUsers(studentIds);

  const result: CourseClassActivityDto[] = courses.map((course) => {
    const sessions: CourseActivitySessionDto[] = course.sessions.map((session) => {
      const attendance = { present: 0, absent: 0, excused: 0 };
      for (const record of session.attendanceRecords) attendance[record.status] += 1;
      const attendanceRecords = session.attendanceRecords.map((record) => {
        const person = names.get(record.studentId);
        return {
          studentId: record.studentId,
          studentName: person?.name ?? 'Student',
          studentEmail: person?.email ?? '',
          status: record.status,
          markedAt: record.markedAt.toISOString(),
        };
      });
      const classWorks = session.assessments.map((assessment) => {
        const submittedCount = assessment.submissions.length;
        const gradedCount = assessment.submissions.filter((submission) => submission.status === 'graded').length;
        return {
          id: assessment.id,
          title: assessment.title,
          dueDate: assessment.dueDate?.toISOString() ?? null,
          maxScore: assessment.maxScore,
          submittedCount,
          gradedCount,
          pendingGradingCount: submittedCount - gradedCount,
        };
      });
      return {
        session: { ...toSessionDto(session), batchName: session.cohort?.name ?? null },
        attendance: { ...attendance, records: attendanceRecords },
        classWorks,
      };
    });
    return {
      courseId: course.id,
      courseTitle: course.title,
      sessions,
      scheduledClasses: sessions.filter(({ session }) => session.status === 'scheduled').length,
      completedClasses: sessions.filter(({ session }) => session.status === 'completed').length,
      classWorksPublished: sessions.reduce((sum, session) => sum + session.classWorks.length, 0),
      classWorkSubmissions: sessions.reduce(
        (sum, session) => sum + session.classWorks.reduce((workSum, work) => workSum + work.submittedCount, 0),
        0
      ),
      classWorksToGrade: sessions.reduce(
        (sum, session) => sum + session.classWorks.reduce((workSum, work) => workSum + work.pendingGradingCount, 0),
        0
      ),
    };
  });
  return result.reduce<CourseClassActivitySummaryDto>(
    (summary, course) => ({
      courses: [...summary.courses, course],
      scheduledClasses: summary.scheduledClasses + course.scheduledClasses,
      completedClasses: summary.completedClasses + course.completedClasses,
      classWorksPublished: summary.classWorksPublished + course.classWorksPublished,
      classWorkSubmissions: summary.classWorkSubmissions + course.classWorkSubmissions,
      classWorksToGrade: summary.classWorksToGrade + course.classWorksToGrade,
    }),
    {
      courses: [],
      scheduledClasses: 0,
      completedClasses: 0,
      classWorksPublished: 0,
      classWorkSubmissions: 0,
      classWorksToGrade: 0,
    }
  );
}
