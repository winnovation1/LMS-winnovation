
import type { AttendanceRecord, CourseSession, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { createNotification, type NotificationType } from '../notifications/notification.service.js';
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
  CreateSessionInput,
  MarkAttendanceInput,
  UpdateSessionInput,
} from './session.validation.js';

// Create sessions for offline courses.
// This operation is idempotent.
export async function ensureSessionsForCourse(
  course: CourseWithSyllabus,
  db: Pick<Prisma.TransactionClient, 'courseSession'> = prisma
): Promise<void> {
  if (course.deliveryMode !== 'offline') {
    return;
  }

  const existing = await db.courseSession.count({
    where: { courseId: course.id },
  });

  if (existing > 0) {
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
      scheduledDate,
      mode: 'offline' as const,
      status: 'scheduled' as const,
      cancelReason: null,
      trainerId: course.trainerId,
    };
  });

  if (sessions.length > 0) {
    await db.courseSession.createMany({
      data: sessions,
    });
  }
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
    orderBy: [{ scheduledDate: 'asc' }, { dayNumber: 'asc' }],
  });
}

function formatClassDateTime(value: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(value);
}

function buildClassNotificationBody(
  courseTitle: string,
  session: CourseSession,
  extraLine?: string,
  includeJoinLink = true
): string {
  const title = session.title?.trim() || `Day ${session.dayNumber}`;
  const time = session.endsAt
    ? `${formatClassDateTime(session.scheduledDate)} – ${formatClassDateTime(session.endsAt)}`
    : formatClassDateTime(session.scheduledDate);

  return [
    `Course: ${courseTitle}`,
    `Class: ${title}`,
    `Schedule: ${time}`,
    session.description ? `Description: ${session.description}` : undefined,
    includeJoinLink && session.meetingLink
      ? `Join link: ${session.meetingLink}`
      : undefined,
    extraLine,
  ]
    .filter(Boolean)
    .join('\n');
}

async function notifyEnrolledStudents(
  courseId: string,
  type: NotificationType,
  title: string,
  body: string
): Promise<void> {
  const enrollments = await prisma.enrollment.findMany({
    where: {
      courseId,
      status: 'active',
    },
    select: { studentId: true },
  });

  const studentIds = [...new Set(enrollments.map((item) => item.studentId))];
  await Promise.all(
    studentIds.map((studentId) =>
      createNotification(studentId, type, title, body)
    )
  );
}

/**
 * Create an additional scheduled class for a trainer's course.
 * Existing syllabus-generated sessions are kept intact; the new class uses
 * the next available day number so the unique course/day constraint remains
 * satisfied.
 */
export async function createCourseSession(
  courseId: string,
  trainerUserId: string,
  input: CreateSessionInput
): Promise<CourseSession> {
  const course = await requireCourse(courseId);

  if (!isCourseTrainer(course, trainerUserId)) {
    throw new ApiError(403, 'You do not have access to this course');
  }

  const scheduledDate = new Date(input.scheduledDate);
  const endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (endsAt && endsAt.getTime() <= scheduledDate.getTime()) {
    throw new ApiError(400, 'Class end time must be after its start time');
  }
  if (input.mode === 'live_online' && !input.meetingLink) {
    throw new ApiError(400, 'A meeting link is required for an online class');
  }

  const aggregate = await prisma.courseSession.aggregate({
    where: { courseId },
    _max: { dayNumber: true },
  });
  const dayNumber = (aggregate._max.dayNumber ?? 0) + 1;

  const session = await prisma.courseSession.create({
    data: {
      courseId,
      dayNumber,
      scheduledDate,
      endsAt,
      title: input.title,
      description: input.description ?? null,
      meetingLink: input.meetingLink ?? null,
      mode: input.mode,
      status: 'scheduled',
      cancelReason: null,
      trainerId: trainerUserId,
    },
  });

  await notifyEnrolledStudents(
    courseId,
    'class_scheduled',
    `New class scheduled: ${input.title}`,
    buildClassNotificationBody(course.title, session)
  );

  return session;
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

  const detailsChanged = [
    input.title,
    input.scheduledDate,
    input.endsAt,
    input.mode,
    input.meetingLink,
    input.description,
  ].some((value) => value !== undefined);

  if (detailsChanged && session.status !== 'scheduled') {
    throw new ApiError(400, 'Only scheduled classes can be edited');
  }

  if (input.status) {
    const allowed = ALLOWED_SESSION_TRANSITIONS[session.status] ?? [];
    if (!allowed.includes(input.status)) {
      throw new ApiError(
        400,
        `Cannot move a session from "${session.status}" to "${input.status}"`
      );
    }
  }

  const nextScheduledDate = input.scheduledDate
    ? new Date(input.scheduledDate)
    : session.scheduledDate;
  const nextEndsAt =
    input.endsAt !== undefined
      ? input.endsAt
        ? new Date(input.endsAt)
        : null
      : session.endsAt;

  if (nextEndsAt && nextEndsAt.getTime() <= nextScheduledDate.getTime()) {
    throw new ApiError(400, 'Class end time must be after its start time');
  }

  const nextMode = input.mode ?? session.mode;
  const nextMeetingLink =
    input.meetingLink !== undefined ? input.meetingLink : session.meetingLink;

  if (nextMode === 'live_online' && !nextMeetingLink) {
    throw new ApiError(400, 'A meeting link is required for an online class');
  }

  const updated = await prisma.courseSession.update({
    where: { id: sessionId },
    data: {
      ...(input.status !== undefined && { status: input.status }),
      ...(input.status !== undefined && {
        cancelReason: input.status === 'cancelled' ? input.cancelReason ?? null : null,
      }),
      ...(input.title !== undefined && { title: input.title }),
      ...(input.scheduledDate !== undefined && { scheduledDate: nextScheduledDate }),
      ...(input.endsAt !== undefined && { endsAt: nextEndsAt }),
      ...(input.mode !== undefined && { mode: input.mode }),
      ...(input.meetingLink !== undefined && { meetingLink: input.meetingLink }),
      ...(input.description !== undefined && {
        description: input.description || null,
      }),
    },
  });

  if (input.status === 'completed' || input.status === 'cancelled') {
    // Holding or cancelling a session can finish the course's schedule, which
    // decides offline completion.
    await tryRecordCourseCompletions(session.courseId);
  }

  if (input.status === 'cancelled') {
    await notifyEnrolledStudents(
      session.courseId,
      'session_cancelled',
      `Class cancelled: ${session.title?.trim() || `Day ${session.dayNumber}`}`,
      buildClassNotificationBody(
        course.title,
        session,
        `Cancellation reason: ${input.cancelReason ?? 'The trainer cancelled this class.'}`,
        false
      )
    );
  } else if (detailsChanged) {
    await notifyEnrolledStudents(
      session.courseId,
      'class_updated',
      `Class updated: ${updated.title?.trim() || `Day ${updated.dayNumber}`}`,
      buildClassNotificationBody(course.title, updated)
    );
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

  const updated = await prisma.$transaction(async (tx) => {
    await Promise.all(
      input.records.map((record) =>
        tx.attendanceRecord.upsert({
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
    return tx.courseSession.update({
      where: { id: sessionId },
      data: {
        status: 'completed',
        cancelReason: null,
      },
    });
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
