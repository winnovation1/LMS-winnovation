import type {
  CollegeAttendanceStudentRowDto,
  CollegeClassActivityDto,
  CollegeCertificateRowDto,
  CollegeCourseOverviewDto,
  CollegeCourseAttendanceDetailDto,
  CollegeDashboardSummaryDto,
  CollegeFacultyDetailDto,
  CollegeProgressRowDto,
  CollegeStudentCourseDto,
  CollegeStudentPageDto,
  CollegeStudentRowDto,
  AttendanceStatus,
  UserStatus,
} from '@forge-loom/shared-types';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { fromPrismaEnum } from '../../utils/prismaEnum.js';
import { loadCompletions, type CourseCompletion } from '../progress/courseCompletion.js';
import type { CourseWithSyllabus } from '../courses/courseAccess.js';
import { loadNamedUsers, nameFromEmail } from '../users/displayName.js';
import { toSessionDto } from '../sessions/session.mapper.js';

/**
 * Read-only College Admin reports. Every query is pinned to `collegeId`
 * (the admin's own college, from the JWT) — never to a client-sent value.
 * Progress and attendance reuse the shared completion rules
 * (progress/courseCompletion.ts) so these numbers match what trainers,
 * students and certificates see.
 */

const ACCESS = ['active', 'completed'] as const;

async function collegeStudentIds(collegeId: string): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: { collegeId, role: 'student' },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

interface EnrollmentRow {
  studentId: string;
  courseId: string;
  status: 'active' | 'completed';
  enrolledAt: Date;
}

/** One row per (student, course): the strongest access-granting enrollment. */
async function loadEnrollments(studentIds: string[], courseId?: string): Promise<EnrollmentRow[]> {
  if (studentIds.length === 0) return [];
  const rows = await prisma.enrollment.findMany({
    where: {
      studentId: { in: studentIds },
      status: { in: [...ACCESS] },
      ...(courseId && { courseId }),
    },
    select: { studentId: true, courseId: true, status: true, enrolledAt: true },
    orderBy: { enrolledAt: 'asc' },
  });
  const byKey = new Map<string, EnrollmentRow>();
  for (const r of rows) {
    const key = `${r.studentId}:${r.courseId}`;
    const prev = byKey.get(key);
    if (!prev || r.status === 'completed') {
      byKey.set(key, {
        studentId: r.studentId,
        courseId: r.courseId,
        status: r.status as 'active' | 'completed',
        enrolledAt: r.enrolledAt,
      });
    }
  }
  return [...byKey.values()];
}

/** Completion per (course, student) for the given enrollments. */
async function loadCompletionIndex(
  enrollments: EnrollmentRow[],
  additionalCourseIds: string[] = []
): Promise<{ courses: Map<string, CourseWithSyllabus>; completion: Map<string, CourseCompletion> }> {
  const courseIds = [...new Set([...enrollments.map((e) => e.courseId), ...additionalCourseIds])];
  const courses = courseIds.length
    ? await prisma.course.findMany({
        where: { id: { in: courseIds } },
        include: { syllabus: { orderBy: { dayNumber: 'asc' } } },
      })
    : [];
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const completion = new Map<string, CourseCompletion>();
  for (const course of courses) {
    const ids = enrollments.filter((e) => e.courseId === course.id).map((e) => e.studentId);
    const map = await loadCompletions(course, ids);
    for (const [studentId, c] of map) completion.set(`${course.id}:${studentId}`, c);
  }
  return { courses: courseById, completion };
}

async function batchMembership(collegeId: string, studentIds: string[]) {
  const rows = studentIds.length
    ? await prisma.cohortMember.findMany({
        where: { studentId: { in: studentIds }, cohort: { collegeId } },
        select: {
          studentId: true,
          cohort: {
            select: { id: true, name: true, courseId: true, trainerId: true, mentorId: true },
          },
        },
      })
    : [];
  const byStudent = new Map<
    string,
    { id: string; name: string; courseId: string | null; trainerId: string | null; mentorId: string | null }[]
  >();
  for (const r of rows) {
    byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), r.cohort]);
  }
  return byStudent;
}

// ---------------------------------------------------------------------------
// Students directory
// ---------------------------------------------------------------------------

export interface StudentQuery {
  q?: string;
  courseId?: string;
  batchId?: string;
  page: number;
  pageSize: number;
}

export async function listCollegeStudents(
  collegeId: string,
  query: StudentQuery
): Promise<CollegeStudentPageDto> {
  const q = query.q?.trim();
  const where: Prisma.UserWhereInput = {
    collegeId,
    role: 'student',
    ...(q && {
      OR: [
        { email: { contains: q, mode: 'insensitive' } },
        { studentProfile: { name: { contains: q, mode: 'insensitive' } } },
      ],
    }),
    ...(query.courseId && {
      enrollments: { some: { courseId: query.courseId, status: { in: [...ACCESS] } } },
    }),
    ...(query.batchId && { cohortMemberships: { some: { cohortId: query.batchId, cohort: { collegeId } } } }),
  };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      include: {
        studentProfile: { include: { mentor: { select: { userId: true } } } },
        _count: { select: { certificates: true } },
      },
      orderBy: [{ studentProfile: { name: 'asc' } }, { email: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);

  const ids = users.map((u) => u.id);
  const enrollments = await loadEnrollments(ids);
  const { courses, completion } = await loadCompletionIndex(enrollments);
  const batches = await batchMembership(collegeId, ids);
  const mentors = await loadNamedUsers(
    users.map((u) => u.studentProfile?.mentor?.userId).filter((id): id is string => Boolean(id))
  );

  const students = users.map((u): CollegeStudentRowDto => {
    const sp = u.studentProfile;
    const studentCourses = enrollments
      .filter((e) => e.studentId === u.id)
      .flatMap((e): CollegeStudentCourseDto[] => {
        const course = courses.get(e.courseId);
        if (!course) return [];
        const c = completion.get(`${e.courseId}:${u.id}`);
        const att = c?.attendance;
        return [
          {
            courseId: course.id,
            title: course.title,
            deliveryMode: course.deliveryMode,
            enrollmentStatus: e.status,
            progressPercent: c?.percent ?? 0,
            modulesCompleted: c?.modulesCompleted ?? 0,
            modulesTotal: c?.modulesTotal ?? course.syllabus.length,
            attendancePercent: att && att.held > 0 ? att.percent : null,
            isComplete: e.status === 'completed' || (c?.isComplete ?? false),
          },
        ];
      });
    return {
      id: u.id,
      name: sp?.name || nameFromEmail(u.email),
      email: u.email,
      status: fromPrismaEnum<UserStatus>(u.status),
      domain: sp?.domain ?? null,
      skills: sp?.skills ?? [],
      linkedIn: sp?.linkedIn ?? null,
      builderScore: sp?.builderScore ?? 0,
      mentorName: sp?.mentor?.userId ? (mentors.get(sp.mentor.userId)?.name ?? null) : null,
      batches: (batches.get(u.id) ?? []).map((b) => ({ id: b.id, name: b.name })),
      courses: studentCourses,
      certificatesIssued: u._count.certificates,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
    };
  });

  return { students, total, page: query.page, pageSize: query.pageSize };
}

// ---------------------------------------------------------------------------
// Trainers & mentors
// ---------------------------------------------------------------------------

export async function listCollegeFacultyDetails(collegeId: string): Promise<CollegeFacultyDetailDto[]> {
  const users = await prisma.user.findMany({
    where: { collegeId, role: { in: ['trainer', 'mentor'] } },
    include: {
      mentorProfile: { select: { _count: { select: { students: true } } } },
      coursesAsTrainer: { select: { id: true, title: true } },
      cohortsAsTrainer: { where: { collegeId }, select: { id: true, name: true, courseId: true } },
      cohortsAsMentor: { where: { collegeId }, select: { id: true, name: true } },
      _count: { select: { teamsAsTrainer: true, teamsAsMentor: true } },
    },
    orderBy: { email: 'asc' },
  });

  const studentIds = await collegeStudentIds(collegeId);
  const studentSet = new Set(studentIds);

  const result: CollegeFacultyDetailDto[] = [];
  for (const u of users) {
    const isTrainer = u.role === 'trainer';
    let studentCount = u.mentorProfile?._count.students ?? 0;
    if (isTrainer) {
      const courseIds = [
        ...new Set([
          ...u.coursesAsTrainer.map((c) => c.id),
          ...u.cohortsAsTrainer.map((c) => c.courseId).filter((id): id is string => Boolean(id)),
        ]),
      ];
      const [enrolled, members] = await Promise.all([
        courseIds.length
          ? prisma.enrollment.findMany({
              where: { courseId: { in: courseIds }, status: { in: [...ACCESS] } },
              select: { studentId: true },
            })
          : Promise.resolve([]),
        prisma.cohortMember.findMany({
          where: { cohort: { trainerId: u.id, collegeId } },
          select: { studentId: true },
        }),
      ]);
      // Only this college's students count towards its trainer workload.
      studentCount = new Set(
        [...enrolled, ...members].map((r) => r.studentId).filter((id) => studentSet.has(id))
      ).size;
    }
    result.push({
      userId: u.id,
      name: nameFromEmail(u.email),
      email: u.email,
      role: isTrainer ? 'trainer' : 'mentor',
      status: fromPrismaEnum<UserStatus>(u.status),
      courses: isTrainer ? u.coursesAsTrainer : [],
      batches: (isTrainer ? u.cohortsAsTrainer : u.cohortsAsMentor).map((b) => ({ id: b.id, name: b.name })),
      studentCount,
      teams: isTrainer ? u._count.teamsAsTrainer : u._count.teamsAsMentor,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Courses overview
// ---------------------------------------------------------------------------

export async function listCollegeCourses(collegeId: string): Promise<CollegeCourseOverviewDto[]> {
  const studentIds = await collegeStudentIds(collegeId);
  const [enrollments, collegeBatches] = await Promise.all([
    loadEnrollments(studentIds),
    prisma.cohort.findMany({
      where: { collegeId, courseId: { not: null } },
      select: { courseId: true },
    }),
  ]);
  const cohortCourseIds = collegeBatches
    .map((batch) => batch.courseId)
    .filter((courseId): courseId is string => Boolean(courseId));
  const { courses, completion } = await loadCompletionIndex(enrollments, cohortCourseIds);
  if (courses.size === 0) return [];
  const courseIds = [...courses.keys()];
  const [batchCounts, heldCounts] = await Promise.all([
    prisma.cohort.groupBy({
      by: ['courseId'],
      where: { collegeId, courseId: { in: courseIds } },
      _count: { _all: true },
    }),
    courseIds.length
      ? prisma.courseSession.groupBy({
          by: ['courseId'],
          where: { courseId: { in: courseIds }, status: 'completed' },
          _count: { _all: true },
        })
      : Promise.resolve([]),
  ]);
  const batchesByCourse = new Map(batchCounts.map((b) => [b.courseId, b._count._all]));
  const heldByCourse = new Map(heldCounts.map((s) => [s.courseId, s._count._all]));
  const trainers = await loadNamedUsers(
    [...courses.values()].map((c) => c.trainerId).filter((id): id is string => Boolean(id))
  );

  return [...courses.values()]
    .map((course) => {
      const rows = enrollments.filter((e) => e.courseId === course.id);
      const percents = rows.map((e) => completion.get(`${course.id}:${e.studentId}`)?.percent ?? 0);
      return {
        courseId: course.id,
        title: course.title,
        description: course.description,
        durationHours: course.durationHours,
        durationDays: course.durationDays,
        deliveryMode: course.deliveryMode,
        status: course.status,
        trainer: course.trainerId ? (trainers.get(course.trainerId) ?? null) : null,
        studentsEnrolled: rows.length,
        completed: rows.filter(
          (e) => e.status === 'completed' || completion.get(`${course.id}:${e.studentId}`)?.isComplete
        ).length,
        averageProgress: percents.length
          ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length)
          : 0,
        batches: batchesByCourse.get(course.id) ?? 0,
        totalClassesHeld: heldByCourse.get(course.id) ?? 0,
      };
    })
    .sort((a, b) => b.studentsEnrolled - a.studentsEnrolled);
}

// ---------------------------------------------------------------------------
// Attendance (student-wise) and progress
// ---------------------------------------------------------------------------

async function scopedStudentIds(collegeId: string, batchId?: string): Promise<string[]> {
  if (!batchId) return collegeStudentIds(collegeId);
  const members = await prisma.cohortMember.findMany({
    where: {
      cohortId: batchId,
      cohort: { collegeId },
      student: { collegeId, role: 'student' },
    },
    select: { studentId: true },
  });
  return members.map((m) => m.studentId);
}

export async function listStudentAttendance(
  collegeId: string,
  filter: { courseId?: string; batchId?: string }
): Promise<CollegeAttendanceStudentRowDto[]> {
  const studentIds = await scopedStudentIds(collegeId, filter.batchId);
  const enrollments = await loadEnrollments(studentIds, filter.courseId);
  const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
  const courses = courseIds.length
    ? await prisma.course.findMany({
        where: { id: { in: courseIds }, deliveryMode: 'offline' },
        select: { id: true, title: true },
      })
    : [];
  if (courses.length === 0) return [];
  const offlineIds = new Set(courses.map((c) => c.id));

  const [sessions, records, names] = await Promise.all([
    prisma.courseSession.groupBy({
      by: ['courseId'],
      where: { courseId: { in: [...offlineIds] }, status: 'completed' },
      _count: { _all: true },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        studentId: { in: studentIds },
        session: { courseId: { in: [...offlineIds] }, status: 'completed' },
      },
      select: {
        studentId: true,
        status: true,
        session: { select: { courseId: true, status: true } },
      },
    }),
    loadNamedUsers(studentIds),
  ]);
  const enrolledPairs = new Set(
    enrollments.map((enrollment) => `${enrollment.courseId}:${enrollment.studentId}`)
  );
  const heldByCourse = new Map(sessions.map((s) => [s.courseId, s._count._all]));
  const titleById = new Map(courses.map((c) => [c.id, c.title]));

  const counts = new Map<string, { present: number; absent: number; excused: number }>();
  for (const r of records) {
    if (
      r.session.status !== 'completed' ||
      !enrolledPairs.has(`${r.session.courseId}:${r.studentId}`)
    ) {
      continue;
    }
    const key = `${r.session.courseId}:${r.studentId}`;
    const c = counts.get(key) ?? { present: 0, absent: 0, excused: 0 };
    c[r.status] += 1;
    counts.set(key, c);
  }

  return enrollments
    .filter((e) => offlineIds.has(e.courseId))
    .map((e) => {
      const c = counts.get(`${e.courseId}:${e.studentId}`) ?? { present: 0, absent: 0, excused: 0 };
      const person = names.get(e.studentId);
      const counted = c.present + c.absent;
      return {
        studentId: e.studentId,
        name: person?.name ?? 'Student',
        email: person?.email ?? '',
        courseId: e.courseId,
        courseTitle: titleById.get(e.courseId) ?? '',
        ...c,
        sessionsHeld: heldByCourse.get(e.courseId) ?? 0,
        attendancePercent: counted > 0 ? Math.round((c.present / counted) * 100) : null,
      };
    })
    .sort((a, b) => a.courseTitle.localeCompare(b.courseTitle) || a.name.localeCompare(b.name));
}

export async function getCollegeCourseAttendanceDetails(
  collegeId: string,
  courseId: string,
  batchId?: string
): Promise<CollegeCourseAttendanceDetailDto> {
  if (batchId) {
    const batch = await prisma.cohort.findFirst({
      where: { id: batchId, collegeId, OR: [{ courseId: null }, { courseId }] },
      select: { id: true },
    });
    if (!batch) {
      throw new ApiError(404, 'Course attendance report not found');
    }
  }

  const studentIds = await scopedStudentIds(collegeId, batchId);
  const [course, college] = await Promise.all([
    prisma.course.findFirst({
      where: {
        id: courseId,
        OR: [
          ...(studentIds.length
            ? [
                {
                  enrollments: {
                    some: { studentId: { in: studentIds }, status: { in: [...ACCESS] } },
                  },
                },
              ]
            : []),
          { cohorts: { some: { collegeId } } },
        ],
      },
      select: {
        id: true,
        title: true,
        description: true,
        durationHours: true,
        durationDays: true,
        deliveryMode: true,
        status: true,
      },
    }),
    prisma.college.findUnique({
      where: { id: collegeId },
      select: { name: true },
    }),
  ]);
  if (!course || !college) {
    throw new ApiError(404, 'Course attendance report not found');
  }

  const enrollments = studentIds.length
    ? await prisma.enrollment.findMany({
        where: {
          courseId,
          studentId: { in: studentIds },
          status: { in: [...ACCESS] },
        },
        select: {
          studentId: true,
          enrolledAt: true,
          student: {
            select: {
              email: true,
              studentProfile: { select: { name: true } },
            },
          },
        },
        orderBy: { enrolledAt: 'asc' },
      })
    : [];

  const studentById = new Map<
    string,
    { studentId: string; name: string; email: string; enrolledAt: Date }
  >();
  for (const enrollment of enrollments) {
    if (!studentById.has(enrollment.studentId)) {
      studentById.set(enrollment.studentId, {
        studentId: enrollment.studentId,
        name: enrollment.student.studentProfile?.name || 'Student',
        email: enrollment.student.email,
        enrolledAt: enrollment.enrolledAt,
      });
    }
  }
  const enrolledStudentIds = [...studentById.keys()];
  const sessions = await prisma.courseSession.findMany({
    where: { courseId, status: 'completed' },
    orderBy: [{ scheduledDate: 'asc' }, { dayNumber: 'asc' }],
    select: { id: true, dayNumber: true, title: true, scheduledDate: true },
  });
  const records = sessions.length
    ? await prisma.attendanceRecord.findMany({
        where: {
          sessionId: { in: sessions.map((session) => session.id) },
          studentId: { in: enrolledStudentIds },
        },
        select: { sessionId: true, studentId: true, status: true },
      })
    : [];
  const recordByKey = new Map(records.map((record) => [`${record.studentId}:${record.sessionId}`, record.status]));

  let present = 0;
  let absent = 0;
  let excused = 0;
  let notMarked = 0;
  const students = [...studentById.values()]
    .map((student) => {
      const attendanceBySession: Record<
        string,
        CollegeCourseAttendanceDetailDto['students'][number]['attendanceBySession'][string]
      > = {};
      let studentPresent = 0;
      let studentAbsent = 0;
      let studentExcused = 0;
      let studentNotMarked = 0;
      for (const session of sessions) {
        const status = recordByKey.get(`${student.studentId}:${session.id}`);
        if (status === 'present') studentPresent += 1;
        else if (status === 'absent') studentAbsent += 1;
        else if (status === 'excused') studentExcused += 1;
        else studentNotMarked += 1;
        attendanceBySession[session.id] = status ?? 'not_marked';
      }
      present += studentPresent;
      absent += studentAbsent;
      excused += studentExcused;
      notMarked += studentNotMarked;
      const counted = studentPresent + studentAbsent;
      return {
        ...student,
        enrolledAt: student.enrolledAt.toISOString(),
        attendanceBySession,
        present: studentPresent,
        absent: studentAbsent,
        excused: studentExcused,
        notMarked: studentNotMarked,
        attendancePercent: counted ? Math.round((studentPresent / counted) * 100) : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
  const counted = present + absent;

  return {
    collegeName: college.name,
    course,
    sessions: sessions.map((session) => ({
      id: session.id,
      dayNumber: session.dayNumber,
      title: session.title,
      scheduledDate: session.scheduledDate.toISOString(),
    })),
    studentsEnrolled: students.length,
    present,
    absent,
    excused,
    notMarked,
    attendancePercent: counted ? Math.round((present / counted) * 100) : null,
    students,
  };
}

export async function listCollegeClassActivity(
  collegeId: string,
  filter: { courseId?: string; batchId?: string }
): Promise<CollegeClassActivityDto[]> {
  const studentIds = await scopedStudentIds(collegeId, filter.batchId);
  const [enrollments, collegeCohorts] = await Promise.all([
    loadEnrollments(studentIds, filter.courseId),
    prisma.cohort.findMany({
      where: {
        collegeId,
        courseId: { not: null, ...(filter.courseId ? { equals: filter.courseId } : {}) },
        ...(filter.batchId && { id: filter.batchId }),
      },
      select: { id: true, courseId: true },
    }),
  ]);
  const courseIds = [
    ...new Set([
      ...enrollments.map(({ courseId }) => courseId),
      ...collegeCohorts.map(({ courseId }) => courseId).filter((id): id is string => Boolean(id)),
    ]),
  ];
  if (courseIds.length === 0) return [];

  const scopedMemberships = studentIds.length
    ? await prisma.cohortMember.findMany({
        where: {
          studentId: { in: studentIds },
          cohort: {
            collegeId,
            courseId: { in: courseIds },
            ...(filter.batchId && { id: filter.batchId }),
          },
        },
        select: { cohortId: true },
      })
    : [];
  const cohortIds = [...new Set(scopedMemberships.map(({ cohortId }) => cohortId))];
  const courses = await prisma.course.findMany({
    where: { id: { in: courseIds } },
    select: {
      id: true,
      title: true,
      sessions: {
        // Another college's batch-only classes on the same course stay private.
        where: { OR: [{ cohortId: null }, { cohort: { collegeId } }] },
        orderBy: [{ scheduledDate: 'asc' }, { dayNumber: 'asc' }],
        include: {
          attendanceRecords: {
            where: { studentId: { in: studentIds } },
            select: { studentId: true, status: true, markedAt: true },
          },
          assessments: {
            where: {
              type: 'assignment',
              OR: [{ cohortId: null }, { cohortId: { in: cohortIds } }],
            },
            select: {
              id: true,
              title: true,
              instructions: true,
              attachmentUrl: true,
              dueDate: true,
              maxScore: true,
              submissions: {
                where: { studentId: { in: studentIds } },
                orderBy: { submittedAt: 'desc' },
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
          },
        },
      },
    },
    orderBy: { title: 'asc' },
  });
  const participantIds = [
    ...new Set(
      courses.flatMap((course) =>
        course.sessions.flatMap((session) => [
          ...session.attendanceRecords.map(({ studentId }) => studentId),
          ...session.assessments.flatMap((assessment) =>
            assessment.submissions.map(({ studentId }) => studentId)
          ),
        ])
      )
    ),
  ];
  const names = await loadNamedUsers(participantIds);

  return courses.map((course): CollegeClassActivityDto => ({
    courseId: course.id,
    courseTitle: course.title,
    sessions: course.sessions.map((session) => {
      const sessionRecords = session.status === 'completed' ? session.attendanceRecords : [];
      const attendance = { present: 0, absent: 0, excused: 0 };
      for (const record of sessionRecords) attendance[record.status] += 1;
      const records = sessionRecords.map((record) => {
        const person = names.get(record.studentId);
        return {
          studentId: record.studentId,
          studentName: person?.name ?? 'Student',
          studentEmail: person?.email ?? '',
          status: record.status as AttendanceStatus,
          markedAt: record.markedAt.toISOString(),
        };
      });
      const classWorks = session.assessments.map((assessment) => ({
        id: assessment.id,
        title: assessment.title,
        instructions: assessment.instructions,
        attachmentUrl: assessment.attachmentUrl,
        dueDate: assessment.dueDate?.toISOString() ?? null,
        maxScore: assessment.maxScore,
        submissions: assessment.submissions.map((submission) => {
          const person = names.get(submission.studentId);
          return {
            id: submission.id,
            studentId: submission.studentId,
            studentName: person?.name ?? 'Student',
            studentEmail: person?.email ?? '',
            responseUrl: submission.responseUrl,
            notes: submission.notes,
            status: submission.status,
            score: submission.score,
            feedback: submission.feedback,
            submittedAt: submission.submittedAt.toISOString(),
            gradedAt: submission.gradedAt?.toISOString() ?? null,
          };
        }),
      }));
      return {
        session: toSessionDto(session),
        attendance: { ...attendance, records },
        classWorks,
      };
    }),
  }));
}

export async function listProgress(
  collegeId: string,
  filter: { courseId?: string; batchId?: string }
): Promise<CollegeProgressRowDto[]> {
  const studentIds = await scopedStudentIds(collegeId, filter.batchId);
  const enrollments = await loadEnrollments(studentIds, filter.courseId);
  const { courses, completion } = await loadCompletionIndex(enrollments);
  if (enrollments.length === 0) return [];
  const courseIds = [...courses.keys()];
  const [batches, certificates, assessments, attendance] = await Promise.all([
    batchMembership(collegeId, studentIds),
    prisma.certificate.findMany({
      where: { studentId: { in: studentIds }, courseId: { in: courseIds } },
      select: { studentId: true, courseId: true },
    }),
    prisma.assessment.findMany({
      where: {
        courseId: { in: courseIds },
        OR: [{ cohortId: null }, { cohort: { collegeId } }],
      },
      select: { id: true, courseId: true, cohortId: true, type: true, maxScore: true },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        studentId: { in: studentIds },
        session: { courseId: { in: courseIds }, status: 'completed' },
      },
      select: { studentId: true, status: true, session: { select: { courseId: true } } },
    }),
  ]);
  const assessmentIds = assessments.map((assessment) => assessment.id);
  const assessmentSubmissions = assessmentIds.length
    ? await prisma.assessmentSubmission.findMany({
        where: { assessmentId: { in: assessmentIds }, studentId: { in: studentIds } },
        select: { assessmentId: true, studentId: true, status: true, score: true },
      })
    : [];
  const personIds = new Set([
    ...studentIds,
    ...[...courses.values()].map((course) => course.trainerId).filter((id): id is string => Boolean(id)),
    ...[...batches.values()].flat().flatMap((batch) => [batch.trainerId, batch.mentorId])
      .filter((id): id is string => Boolean(id)),
  ]);
  const names = await loadNamedUsers([...personIds]);
  const certified = new Set(certificates.map((c) => `${c.courseId}:${c.studentId}`));
  const submissionByKey = new Map(
    assessmentSubmissions.map((submission) => [
      `${submission.studentId}:${submission.assessmentId}`,
      submission,
    ])
  );
  const attendanceByKey = new Map<string, { present: number; absent: number; excused: number }>();
  for (const record of attendance) {
    const key = `${record.session.courseId}:${record.studentId}`;
    const counts = attendanceByKey.get(key) ?? { present: 0, absent: 0, excused: 0 };
    counts[record.status] += 1;
    attendanceByKey.set(key, counts);
  }

  return enrollments
    .flatMap((e): CollegeProgressRowDto[] => {
      const course = courses.get(e.courseId);
      if (!course) return [];
      const c = completion.get(`${e.courseId}:${e.studentId}`);
      const person = names.get(e.studentId);
      const studentBatches = batches.get(e.studentId) ?? [];
      const courseBatches = studentBatches.filter(
        (batch) => batch.courseId === course.id || batch.courseId === null
      );
      const assignedAssessments = assessments.filter(
        (assessment) =>
          assessment.courseId === course.id &&
          (assessment.cohortId === null ||
            studentBatches.some(
              (batch) =>
                batch.id === assessment.cohortId &&
                (batch.courseId === null || batch.courseId === course.id)
            ))
      );
      const assignmentAssessments = assignedAssessments.filter((assessment) => assessment.type === 'assignment');
      const scoredAssessments = assignedAssessments.filter(
        (assessment) => assessment.type === 'quiz' || assessment.type === 'exam'
      );
      const assignmentSubmissions = assignmentAssessments.filter((assessment) =>
        submissionByKey.has(`${e.studentId}:${assessment.id}`)
      );
      const attendanceCounts = attendanceByKey.get(`${course.id}:${e.studentId}`) ?? {
        present: 0,
        absent: 0,
        excused: 0,
      };
      const attendanceCounted = attendanceCounts.present + attendanceCounts.absent;
      const batchTrainer = courseBatches.find((batch) => batch.trainerId)?.trainerId;
      const batchMentor = courseBatches.find((batch) => batch.mentorId)?.mentorId;
      const trainerId = batchTrainer ?? course.trainerId;
      const assessmentPercentages = scoredAssessments.flatMap((assessment) => {
        const submission = submissionByKey.get(`${e.studentId}:${assessment.id}`);
        return submission?.score !== null && submission?.score !== undefined && assessment.maxScore > 0
          ? [(submission.score / assessment.maxScore) * 100]
          : [];
      });
      return [
        {
          studentId: e.studentId,
          name: person?.name ?? 'Student',
          email: person?.email ?? '',
          courseId: course.id,
          courseTitle: course.title,
          deliveryMode: course.deliveryMode,
          enrolledAt: e.enrolledAt.toISOString(),
          batchIds: courseBatches.map((batch) => batch.id),
          batchNames: courseBatches.map((batch) => batch.name),
          progressPercent: c?.percent ?? 0,
          modulesCompleted: c?.modulesCompleted ?? 0,
          modulesTotal: c?.modulesTotal ?? course.syllabus.length,
          isComplete: e.status === 'completed' || (c?.isComplete ?? false),
          certificateIssued: certified.has(`${course.id}:${e.studentId}`),
          attendancePresent: attendanceCounts.present,
          attendanceAbsent: attendanceCounts.absent,
          attendanceExcused: attendanceCounts.excused,
          attendancePercent: attendanceCounted
            ? Math.round((attendanceCounts.present / attendanceCounted) * 100)
            : null,
          assignmentsSubmitted: assignmentSubmissions.length,
          assignmentsPending: assignmentAssessments.length - assignmentSubmissions.length,
          assessmentsSubmitted: scoredAssessments.filter((assessment) =>
            submissionByKey.has(`${e.studentId}:${assessment.id}`)
          ).length,
          assessmentsTotal: scoredAssessments.length,
          averageAssessmentPercent: assessmentPercentages.length
            ? Math.round(
                (assessmentPercentages.reduce((sum, score) => sum + score, 0) / assessmentPercentages.length) * 10
              ) / 10
            : null,
          trainerName: trainerId ? names.get(trainerId)?.name ?? null : null,
          mentorName: batchMentor ? names.get(batchMentor)?.name ?? null : null,
        },
      ];
    })
    .sort((a, b) => a.courseTitle.localeCompare(b.courseTitle) || b.progressPercent - a.progressPercent);
}

// ---------------------------------------------------------------------------
// Certificates (view only; verification goes through the public /verify page)
// ---------------------------------------------------------------------------

export async function listCertificates(
  collegeId: string,
  filter: { courseId?: string; batchId?: string }
): Promise<CollegeCertificateRowDto[]> {
  const studentIds = await scopedStudentIds(collegeId, filter.batchId);
  const rows = studentIds.length
    ? await prisma.certificate.findMany({
        where: { studentId: { in: studentIds }, ...(filter.courseId && { courseId: filter.courseId }) },
        orderBy: { issuedAt: 'desc' },
      })
    : [];
  const names = await loadNamedUsers(rows.map((r) => r.studentId));
  return rows.map((r) => ({
    id: r.id,
    studentId: r.studentId,
    studentName: names.get(r.studentId)?.name ?? 'Student',
    studentEmail: names.get(r.studentId)?.email ?? '',
    courseId: r.courseId,
    courseTitle: r.courseTitle,
    issuedAt: r.issuedAt.toISOString(),
    verifyPath: `/verify/${encodeURIComponent(r.token)}`,
  }));
}

// ---------------------------------------------------------------------------
// Dashboard summary
// ---------------------------------------------------------------------------

export async function getDashboardSummary(collegeId: string): Promise<CollegeDashboardSummaryDto> {
  const studentIds = await collegeStudentIds(collegeId);
  const enrollments = await loadEnrollments(studentIds);
  const collegeCohorts = await prisma.cohort.findMany({
    where: { collegeId, courseId: { not: null } },
    select: { id: true, courseId: true },
  });
  const collegeCourseIds = [
    ...new Set([
      ...enrollments.map(({ courseId }) => courseId),
      ...collegeCohorts.map(({ courseId }) => courseId).filter((id): id is string => Boolean(id)),
    ]),
  ];
  const cohortIds = collegeCohorts.map(({ id }) => id);
  const sessions = collegeCourseIds.length
    ? await prisma.courseSession.findMany({
        where: { courseId: { in: collegeCourseIds } },
        select: { id: true, courseId: true, status: true },
      })
    : [];
  const offlineCourses = collegeCourseIds.length
    ? await prisma.course.findMany({
        where: { id: { in: collegeCourseIds }, deliveryMode: 'offline' },
        select: { id: true },
      })
    : [];
  const offlineCourseIds = new Set(offlineCourses.map(({ id }) => id));
  const completedOfflineSessions = sessions.filter(
    (session) => session.status === 'completed' && offlineCourseIds.has(session.courseId)
  );
  const completedSessionIds = completedOfflineSessions.map(({ id }) => id);
  const enrolledPairs = new Set(
    enrollments.map((enrollment) => `${enrollment.courseId}:${enrollment.studentId}`)
  );
  const classWorks = sessions.length
    ? await prisma.assessment.findMany({
        where: {
          courseSessionId: { in: sessions.map(({ id }) => id) },
          type: 'assignment',
          OR: [{ cohortId: null }, { cohortId: { in: cohortIds } }],
        },
        select: {
          submissions: {
            where: { studentId: { in: studentIds } },
            select: { status: true },
          },
        },
      })
    : [];
  const { completion } = await loadCompletionIndex(enrollments);

  const [batches, faculty, pendingRequests, attendanceRows, certificatesIssued] = await Promise.all([
    prisma.cohort.count({ where: { collegeId } }),
    prisma.user.count({ where: { collegeId, role: { in: ['trainer', 'mentor'] } } }),
    prisma.trainerEnrollmentRequest.count({ where: { collegeId, status: 'pending' } }),
    studentIds.length && completedSessionIds.length
      ? prisma.attendanceRecord.findMany({
          where: {
            studentId: { in: studentIds },
            sessionId: { in: completedSessionIds },
          },
          select: { studentId: true, sessionId: true, status: true },
        })
      : Promise.resolve([]),
    studentIds.length ? prisma.certificate.count({ where: { studentId: { in: studentIds } } }) : 0,
  ]);

  const courseBySessionId = new Map(
    completedOfflineSessions.map(({ id, courseId }) => [id, courseId])
  );
  let present = 0;
  let absent = 0;
  for (const row of attendanceRows) {
    const courseId = courseBySessionId.get(row.sessionId);
    if (!courseId || !enrolledPairs.has(`${courseId}:${row.studentId}`)) continue;
    if (row.status === 'present') present += 1;
    else if (row.status === 'absent') absent += 1;
  }
  const percents = [...completion.values()].map((c) => c.percent);

  return {
    students: studentIds.length,
    batches,
    courses: collegeCourseIds.length,
    faculty,
    pendingRequests,
    attendancePercent: present + absent > 0 ? Math.round((present / (present + absent)) * 100) : null,
    averageProgress: percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : 0,
    certificatesIssued,
    scheduledClasses: sessions.filter((session) => session.status === 'scheduled').length,
    completedClasses: sessions.filter((session) => session.status === 'completed').length,
    classWorksPublished: classWorks.length,
    classWorkSubmissions: classWorks.reduce((sum, work) => sum + work.submissions.length, 0),
    classWorksToGrade: classWorks.reduce(
      (sum, work) => sum + work.submissions.filter((submission) => submission.status === 'submitted').length,
      0
    ),
  };
}
