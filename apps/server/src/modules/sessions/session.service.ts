
import type { AttendanceRecord, CourseSession } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { createNotification } from '../notifications/notification.service.js';
import type { RosterEntryDto } from '@forge-loom/shared-types';
import { loadEnrollmentEligibility } from '../certificates/certificateEligibility.js';
import { tryRecordCourseCompletions } from '../progress/courseCompletion.js';
import {
  canManageCourseContent,
  canViewCourse,
  isCourseAdminOwner,
  isCourseTrainer,
  requireCourse,
  type CourseWithSyllabus,
} from '../courses/courseAccess.js';
import type {
  MarkAttendanceInput,
  UpdateSessionInput,
} from './session.validation.js';

// Create sessions for offline courses.
// This operation is idempotent.
export async function ensureSessionsForCourse(
  course: CourseWithSyllabus
): Promise<void> {
  if (course.deliveryMode !== 'offline') {
    return;
  }

  const existing = await prisma.courseSession.count({
    where: { courseId: course.id },
  });

  if (existing > 0) {
    const sessions = await prisma.courseSession.findMany({
      where: { courseId: course.id, status: 'scheduled' },
    });
    await notifyCourseSessions(course, sessions);
    return;
  }

  const baseDate = new Date();

  const sessions = course.syllabus.map((day) => {
    const scheduledDate = new Date(baseDate);
    scheduledDate.setDate(
      scheduledDate.getDate() + (day.dayNumber - 1)
    );

    return {
      courseId: course.id,
      dayNumber: day.dayNumber,
      title: day.title,
      description: day.description,
      scheduledDate,
      mode: 'offline' as const,
      status: 'scheduled' as const,
      cancelReason: null,
      trainerId: course.trainerId,
    };
  });

  if (sessions.length > 0) {
    await prisma.courseSession.createMany({
      data: sessions,
      skipDuplicates: true,
    });
    const created = await prisma.courseSession.findMany({
      where: { courseId: course.id, status: 'scheduled' },
    });
    await notifyCourseSessions(course, created);
  }
}

async function notifyCourseSessions(
  course: Pick<CourseWithSyllabus, 'id' | 'title'>,
  sessions: CourseSession[]
): Promise<void> {
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId: course.id, status: { in: ['active', 'completed'] } },
    select: { studentId: true },
  });
  await Promise.all(
    sessions.flatMap((session) =>
      enrollments.map((enrollment) => {
        const scheduled = session.scheduledDate.toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Asia/Kolkata',
        });
        const title = session.title || `Day ${session.dayNumber}`;
        const body = [
          `${course.title} · ${title} · ${scheduled}`,
          session.meetingLink ? `Join: ${session.meetingLink}` : '',
        ]
          .filter(Boolean)
          .join(' — ');
        const dedupeKey = [
          'class',
          session.id,
          enrollment.studentId,
          session.scheduledDate.toISOString(),
          session.meetingLink ?? 'no-link',
          session.endsAt?.toISOString() ?? 'no-end',
        ].join(':');
        return createNotification(
          enrollment.studentId,
          'class_scheduled',
          `Upcoming class: ${title}`,
          body,
          dedupeKey
        );
      })
    )
  );
}

interface Viewer {
  userId: string;
  role: string;
}

export async function listCourseSessions(
  courseId: string,
  viewer: Viewer
): Promise<CourseSession[]> {
  const course = await requireCourse(courseId);

  if (!(await canViewCourse(course, viewer))) {
    throw new ApiError(404, 'Course not found');
  }

  return prisma.courseSession.findMany({
    where: { courseId },
    orderBy: { dayNumber: 'asc' },
  });
}

/**
 * Students on a course (active + completed enrollments) with their
 * completion and certificate eligibility. Open to the course's trainer and
 * its owning course admin — the two roles that may issue certificates.
 */
export async function getRoster(courseId: string, viewerUserId: string): Promise<RosterEntryDto[]> {
  const course = await requireCourse(courseId);
  if (!(await canManageCourseContent(course, viewerUserId))) {
    throw new ApiError(403, 'You do not have access to this course');
  }

  const enrollments = await prisma.enrollment.findMany({
    where: { courseId, status: { in: ['active', 'completed'] } },
    orderBy: { createdAt: 'asc' },
  });

  const students = await prisma.user.findMany({
    where: {
      id: { in: enrollments.map((enrollment) => enrollment.studentId) },
    },
  });
  const emailByStudentId = new Map(students.map((s) => [s.id, s.email]));
  const eligibility = await loadEnrollmentEligibility(course, enrollments);

  return enrollments.flatMap((enrollment) => {
    const details = eligibility.get(enrollment.id);
    if (!details) return [];
    return [
      {
        studentId: enrollment.studentId,
        email: emailByStudentId.get(enrollment.studentId) ?? '',
        enrollmentId: enrollment.id,
        enrollmentStatus: enrollment.status,
        completion: details.completion,
        eligibility: details.eligibility,
        certificate: details.certificate
          ? { id: details.certificate.id, issuedAt: details.certificate.issuedAt.toISOString() }
          : null,
      },
    ];
  });
}

async function getOwnedSession(
  sessionId: string,
  trainerUserId: string
) {
  const session = await prisma.courseSession.findUnique({
    where: { id: sessionId },
  });

  if (!session) {
    throw new ApiError(404, 'Session not found');
  }

  const course = await requireCourse(session.courseId);

  if (!isCourseTrainer(course, trainerUserId)) {
    throw new ApiError(403, 'You do not have access to this session');
  }

  return { session, course };
}

const ALLOWED_SESSION_TRANSITIONS: Record<string, string[]> = {
  scheduled: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export async function updateSession(
  sessionId: string,
  trainerUserId: string,
  input: UpdateSessionInput
): Promise<CourseSession> {
  const { session, course } = await getOwnedSession(
    sessionId,
    trainerUserId
  );

  const nextStatus = input.status ?? session.status;
  const allowed = ALLOWED_SESSION_TRANSITIONS[session.status] ?? [];
  if (input.status && !allowed.includes(input.status)) {
    throw new ApiError(
      400,
      `Cannot move a session from "${session.status}" to "${input.status}"`
    );
  }
  if (!input.status && session.status !== 'scheduled') {
    throw new ApiError(400, 'Only scheduled classes can be rescheduled');
  }

  const cancelReason =
    nextStatus === 'cancelled'
      ? input.cancelReason ?? null
      : null;

  const updated = await prisma.courseSession.update({
    where: { id: sessionId },
    data: {
      ...(input.status && { status: input.status }),
      ...(input.status === 'cancelled' && { cancelReason }),
      ...(input.scheduledDate && { scheduledDate: new Date(input.scheduledDate) }),
      ...(input.endsAt !== undefined && {
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
      }),
      ...(input.meetingLink !== undefined && { meetingLink: input.meetingLink || null }),
    },
  });

  // Holding or cancelling a session can finish the course's schedule, which
  // decides offline completion.
  await tryRecordCourseCompletions(session.courseId);

  if (nextStatus === 'cancelled') {
    const enrollments = await prisma.enrollment.findMany({
      where: {
        courseId: session.courseId,
        status: { in: ['active', 'completed'] },
      },
    });

    await Promise.all(
      enrollments.map((enrollment) =>
        createNotification(
          enrollment.studentId,
          'session_cancelled',
          `Day ${session.dayNumber} session cancelled`,
          cancelReason ?? undefined,
          `class-cancelled:${session.id}:${enrollment.studentId}`
        )
      )
    );
  } else if (updated.status === 'scheduled') {
    await notifyCourseSessions(course, [updated]);
  }

  return updated;
}

// Saved attendance record returned to the trainer.
export interface SessionAttendanceRow {
  studentId: string;
  status: AttendanceRecord['status'];
  markedAt: Date;
}

// NEW: Fetch previously saved attendance for a session.
// This allows the trainer to reopen attendance and see existing marks.
export async function getSessionAttendance(
  sessionId: string,
  trainerUserId: string
): Promise<SessionAttendanceRow[]> {
  const { session } = await getOwnedSession(
    sessionId,
    trainerUserId
  );

  const records = await prisma.attendanceRecord.findMany({
    where: { sessionId: session.id },
    orderBy: { markedAt: 'asc' },
    select: {
      studentId: true,
      status: true,
      markedAt: true,
    },
  });

  return records;
}

// Save or update attendance.
// Taking attendance also marks the session completed.
export async function markAttendance(
  sessionId: string,
  trainerUserId: string,
  input: MarkAttendanceInput
): Promise<CourseSession> {
  const { session, course } = await getOwnedSession(
    sessionId,
    trainerUserId
  );

  if (session.status === 'cancelled') {
    throw new ApiError(
      400,
      'Cannot mark attendance for a cancelled session'
    );
  }

  const enrollments = await prisma.enrollment.findMany({
    where: {
      courseId: course.id,
      status: { in: ['active', 'completed'] },
    },
    select: {
      studentId: true,
    },
  });

  const enrolledStudentIds = new Set(
    enrollments.map((enrollment) => enrollment.studentId)
  );

  const invalid = input.records.filter(
    (record) => !enrolledStudentIds.has(record.studentId)
  );

  if (invalid.length > 0) {
    throw new ApiError(
      400,
      `Not enrolled in this course: ${invalid
        .map((record) => record.studentId)
        .join(', ')}`
    );
  }

  const markedAt = new Date();

  await prisma.$transaction(
    input.records.map((record) =>
      prisma.attendanceRecord.upsert({
        where: {
          sessionId_studentId: {
            sessionId: session.id,
            studentId: record.studentId,
          },
        },
        update: {
          status: record.status,
          markedAt,
          markedBy: trainerUserId,
        },
        create: {
          sessionId: session.id,
          studentId: record.studentId,
          status: record.status,
          markedAt,
          markedBy: trainerUserId,
        },
      })
    )
  );

  const updated = await prisma.courseSession.update({
    where: { id: sessionId },
    data: {
      status: 'completed',
      cancelReason: null,
    },
  });
  // Attendance can complete the course for students who now meet the policy.
  await tryRecordCourseCompletions(course.id);
  return updated;
}

export interface AttendanceHistoryRow {
  session: CourseSession;
  status: AttendanceRecord['status'] | null;
  markedAt: Date | null;
}

export async function getStudentAttendance(
  studentId: string,
  courseId: string,
  viewer: Viewer
): Promise<AttendanceHistoryRow[]> {
  const course = await requireCourse(courseId);

  const allowed =
    viewer.userId === studentId ||
    isCourseTrainer(course, viewer.userId) ||
    (await isCourseAdminOwner(course, viewer.userId));

  if (!allowed) {
    throw new ApiError(
      403,
      'You do not have access to this attendance history'
    );
  }

  const sessions = await prisma.courseSession.findMany({
    where: { courseId },
    orderBy: { dayNumber: 'asc' },
  });

  const records = await prisma.attendanceRecord.findMany({
    where: {
      studentId,
      sessionId: { in: sessions.map((session) => session.id) },
    },
  });

  const recordBySession = new Map(
    records.map((record) => [record.sessionId, record])
  );

  return sessions.map((session) => {
    const record = recordBySession.get(session.id);

    return {
      session,
      status: record?.status ?? null,
      markedAt: record?.markedAt ?? null,
    };
  });
}
