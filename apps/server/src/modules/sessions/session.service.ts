
import type { AttendanceRecord, CourseSession, Prisma } from '@prisma/client';
import { Role } from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { createNotification, type NotificationType } from '../notifications/notification.service.js';
import type { RosterEntryDto } from '@forge-loom/shared-types';
import { loadEnrollmentEligibility } from '../certificates/certificateEligibility.js';
import { tryRecordCourseCompletions } from '../progress/courseCompletion.js';
import { issueEligibleCertificatesForProgress } from '../certificates/certificate.service.js';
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
import type { AuthenticatedUser } from '../../middleware/authenticate.js';

type SessionDb = Pick<
  Prisma.TransactionClient,
  'courseSession' | 'enrollment' | 'cohortMember' | 'notification'
>;

// Create sessions for offline courses.
// This operation is idempotent.
export async function ensureSessionsForCourse(
  course: CourseWithSyllabus,
  db: SessionDb = prisma
): Promise<void> {
  if (course.deliveryMode === 'offline') {
    const existing = await db.courseSession.count({
      where: { courseId: course.id },
    });

    if (existing === 0) {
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
        await db.courseSession.createMany({
          data: sessions,
          skipDuplicates: true,
        });
      }
    }
  }

  await notifyUpcomingSessions(course, db);
}

/** One "class scheduled" notice per student and class, however it was triggered. */
function classNoticeKey(sessionId: string, studentId: string): string {
  return `class:${sessionId}:${studentId}`;
}

/**
 * Tells students about the upcoming classes they have not been told about yet
 * (they enrolled after the class was scheduled). Runs on the caller's client so
 * it also works inside the transaction that creates the enrollment.
 */
async function notifyUpcomingSessions(
  course: Pick<CourseWithSyllabus, 'id' | 'title'>,
  db: SessionDb
): Promise<void> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const sessions = await db.courseSession.findMany({
    where: { courseId: course.id, status: 'scheduled', scheduledDate: { gte: startOfToday } },
  });
  if (sessions.length === 0) return;

  const enrollments = await db.enrollment.findMany({
    where: { courseId: course.id, status: { in: ['active', 'completed'] } },
    select: { studentId: true },
  });
  const members = sessions.some((session) => session.cohortId)
    ? await db.cohortMember.findMany({
        where: { cohort: { courseId: course.id } },
        select: { cohortId: true, studentId: true },
      })
    : [];

  const data = sessions.flatMap((session) => {
    const recipients = session.cohortId
      ? members.filter((member) => member.cohortId === session.cohortId)
      : enrollments;
    const studentIds = [...new Set(recipients.map(({ studentId }) => studentId))];
    return studentIds.map((userId) => ({
      userId,
      type: 'class_scheduled' as const,
      title: `Upcoming class: ${session.title?.trim() || `Day ${session.dayNumber}`}`,
      body: buildClassNotificationBody(course.title, session),
      dedupeKey: classNoticeKey(session.id, userId),
    }));
  });
  if (data.length > 0) {
    await db.notification.createMany({ data, skipDuplicates: true });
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

  // A batch-only class (and its joining link) is visible to that batch's students only.
  const batchFilter =
    viewer.role === Role.Student
      ? {
          OR: [
            { cohortId: null },
            { cohort: { members: { some: { studentId: viewer.userId } } } },
          ],
        }
      : {};
  return prisma.courseSession.findMany({
    where: { courseId, ...batchFilter },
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
    session.topic ? `Topic: ${session.topic}` : undefined,
    `Schedule: ${time}`,
    session.description ? `Description: ${session.description}` : undefined,
    session.meetingPlatform ? `Platform: ${session.meetingPlatform}` : undefined,
    includeJoinLink && session.meetingLink
      ? `Join link: ${session.meetingLink}`
      : undefined,
    session.instructions ? `Instructions: ${session.instructions}` : undefined,
    extraLine,
  ]
    .filter(Boolean)
    .join('\n');
}

async function notifyEnrolledStudents(
  courseId: string,
  type: NotificationType,
  title: string,
  body: string,
  cohortId?: string | null,
  dedupeKey?: (studentId: string) => string
): Promise<void> {
  const enrollments = cohortId
    ? await prisma.cohortMember.findMany({ where: { cohortId }, select: { studentId: true } })
    : await prisma.enrollment.findMany({
        where: { courseId, status: { in: ['active', 'completed'] } },
        select: { studentId: true },
      });
  const studentIds = [...new Set(enrollments.map((item) => item.studentId))];
  const results = await Promise.allSettled(studentIds.map((studentId) => createNotification(studentId, type, title, body, dedupeKey?.(studentId))));
  results.forEach((result, index) => {
    if (result.status === 'rejected') console.error(`Class notification failed for student ${studentIds[index]}:`, result.reason);
  });
}

/**
 * Create an additional scheduled class for a trainer's course.
 * Existing syllabus-generated sessions are kept intact; the new class uses
 * the next available day number so the unique course/day constraint remains
 * satisfied.
 */
export async function createCourseSession(
  courseId: string,
  viewer: AuthenticatedUser,
  input: CreateSessionInput
): Promise<CourseSession> {
  const course = await requireCourse(courseId);
  const isOwner = viewer.role === Role.CourseAdmin && (await canManageCourseContent(course, viewer.userId));
  const isTrainer = isCourseTrainer(course, viewer.userId);
  if (!isOwner && !isTrainer) {
    throw new ApiError(403, 'You do not have access to this course');
  }

  if (input.cohortId) {
    const cohort = await prisma.cohort.findFirst({ where: { id: input.cohortId, courseId } });
    if (!cohort) throw new ApiError(400, 'Selected batch does not belong to this course');
  } else if (isOwner) {
    throw new ApiError(400, 'Select a batch for this class');
  }
  const trainerId = input.trainerId ?? (input.cohortId
    ? (await prisma.cohort.findUnique({ where: { id: input.cohortId }, select: { trainerId: true } }))?.trainerId
    : course.trainerId);
  if (!trainerId) throw new ApiError(400, 'Select a trainer assigned to this course or batch');
  const trainerAssigned = input.cohortId
    ? await prisma.cohort.count({ where: { id: input.cohortId, OR: [{ trainerId }, { course: { trainerId } }] } })
    : await prisma.course.count({ where: { id: courseId, trainerId } });
  if (trainerAssigned === 0) throw new ApiError(400, 'Selected trainer is not assigned to this course or batch');

  const scheduledDate = new Date(input.scheduledDate);
  const endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (scheduledDate.getTime() <= Date.now()) throw new ApiError(400, 'Class date and time must be in the future');
  if (endsAt && endsAt.getTime() <= scheduledDate.getTime()) {
    throw new ApiError(400, 'Class end time must be after its start time');
  }
  if (input.mode === 'live_online' && !input.meetingLink) {
    throw new ApiError(400, 'A meeting link is required for an online class');
  }

  const conflict = await prisma.courseSession.findFirst({
    where: {
      status: 'scheduled',
      scheduledDate: { lt: endsAt ?? new Date(scheduledDate.getTime() + 60 * 60 * 1000) },
      OR: [
        { trainerId, endsAt: { gt: scheduledDate } },
        { trainerId, endsAt: null, scheduledDate: { gte: scheduledDate } },
        ...(input.cohortId ? [
          { cohortId: input.cohortId, endsAt: { gt: scheduledDate } },
          { cohortId: input.cohortId, endsAt: null, scheduledDate: { gte: scheduledDate } },
        ] : []),
      ],
    },
    select: { id: true },
  });
  if (conflict) throw new ApiError(409, 'The selected trainer already has a class during this time');

  const aggregate = await prisma.courseSession.aggregate({
    where: { courseId },
    _max: { dayNumber: true },
  });
  const dayNumber = (aggregate._max.dayNumber ?? 0) + 1;

  const session = await prisma.courseSession.create({
    data: {
      courseId,
      cohortId: input.cohortId ?? null,
      dayNumber,
      scheduledDate,
      endsAt,
      title: input.title,
      description: input.description ?? null,
      topic: input.topic ?? null,
      instructions: input.instructions ?? null,
      meetingLink: input.meetingLink ?? null,
      meetingPlatform: input.meetingPlatform ?? null,
      mode: input.mode,
      status: 'scheduled',
      cancelReason: null,
      trainerId,
    },
  });

  await notifyEnrolledStudents(
    courseId,
    'class_scheduled',
    `New class scheduled: ${input.title}`,
    buildClassNotificationBody(course.title, session),
    session.cohortId,
    (studentId) => classNoticeKey(session.id, studentId)
  );
  try {
    await createNotification(trainerId, 'class_scheduled', `Class assigned: ${input.title}`, buildClassNotificationBody(course.title, session));
  } catch (err) {
    console.error(`Class notification failed for trainer ${trainerId}:`, err);
  }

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
  const profiles = await prisma.studentProfile.findMany({
    where: { userId: { in: enrollments.map((enrollment) => enrollment.studentId) } },
    select: { userId: true, name: true },
  });
  const nameByStudentId = new Map(profiles.map((profile) => [profile.userId, profile.name]));
  const members = await prisma.cohortMember.findMany({
    where: { studentId: { in: enrollments.map((enrollment) => enrollment.studentId) }, cohort: { courseId } },
    select: { studentId: true, cohort: { select: { name: true } } },
  });
  const batchesByStudent = new Map<string, string[]>();
  for (const member of members) {
    batchesByStudent.set(member.studentId, [...(batchesByStudent.get(member.studentId) ?? []), member.cohort.name]);
  }
  const heldSessions = await prisma.courseSession.findMany({ where: { courseId, status: 'completed' }, select: { id: true } });
  const attendanceRecords = heldSessions.length
    ? await prisma.attendanceRecord.findMany({
        where: { sessionId: { in: heldSessions.map(({ id }) => id) }, studentId: { in: enrollments.map((enrollment) => enrollment.studentId) } },
        select: { studentId: true, status: true },
      })
    : [];
  const attendedByStudent = new Map<string, number>();
  for (const record of attendanceRecords) {
    if (record.status === 'present' || record.status === 'excused') {
      attendedByStudent.set(record.studentId, (attendedByStudent.get(record.studentId) ?? 0) + 1);
    }
  }
  const assignments = await prisma.assessment.findMany({ where: { courseId, type: 'assignment' }, select: { id: true } });
  const assessments = await prisma.assessment.findMany({ where: { courseId, type: { in: ['quiz', 'exam'] } }, select: { id: true } });
  const submissions = assignments.length
    ? await prisma.assessmentSubmission.findMany({
        where: { assessmentId: { in: assignments.map(({ id }) => id) }, studentId: { in: enrollments.map((enrollment) => enrollment.studentId) } },
        select: { studentId: true, assessmentId: true },
      })
    : [];
  const assessmentSubmissions = assessments.length
    ? await prisma.assessmentSubmission.findMany({
        where: { assessmentId: { in: assessments.map(({ id }) => id) }, studentId: { in: enrollments.map((enrollment) => enrollment.studentId) } },
        select: { studentId: true, assessmentId: true },
      })
    : [];
  const submittedByStudent = new Map<string, Set<string>>();
  for (const submission of submissions) {
    const submitted = submittedByStudent.get(submission.studentId) ?? new Set<string>();
    submitted.add(submission.assessmentId);
    submittedByStudent.set(submission.studentId, submitted);
  }
  const assessedByStudent = new Map<string, Set<string>>();
  for (const submission of assessmentSubmissions) {
    const submitted = assessedByStudent.get(submission.studentId) ?? new Set<string>();
    submitted.add(submission.assessmentId);
    assessedByStudent.set(submission.studentId, submitted);
  }
  const eligibility = await loadEnrollmentEligibility(course, enrollments);

  return enrollments.flatMap((enrollment) => {
    const details = eligibility.get(enrollment.id);
    if (!details) return [];
    return [
      {
        studentId: enrollment.studentId,
        studentName: nameByStudentId.get(enrollment.studentId) ?? 'Student',
        email: emailByStudentId.get(enrollment.studentId) ?? '',
        batchNames: batchesByStudent.get(enrollment.studentId) ?? [],
        attendancePercent: heldSessions.length
          ? Math.floor(((attendedByStudent.get(enrollment.studentId) ?? 0) / heldSessions.length) * 100)
          : null,
        assignmentProgress: {
          submitted: submittedByStudent.get(enrollment.studentId)?.size ?? 0,
          total: assignments.length,
        },
        assessmentProgress: {
          submitted: assessedByStudent.get(enrollment.studentId)?.size ?? 0,
          total: assessments.length,
        },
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
  inputViewer: AuthenticatedUser | string
) {
  const viewer: AuthenticatedUser = typeof inputViewer === 'string'
    ? { userId: inputViewer, role: Role.Trainer }
    : inputViewer;
  const session = await prisma.courseSession.findUnique({
    where: { id: sessionId },
  });

  if (!session) {
    throw new ApiError(404, 'Session not found');
  }

  const course = await requireCourse(session.courseId);

  if (!isCourseTrainer(course, viewer.userId) && !(viewer.role === Role.CourseAdmin && await canManageCourseContent(course, viewer.userId))) {
    throw new ApiError(403, 'You do not have access to this session');
  }

  return { session, course };
}

const ALLOWED_SESSION_TRANSITIONS: Record<string, string[]> = {
  scheduled: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const CLASS_DETAIL_FIELDS = [
  'title',
  'scheduledDate',
  'endsAt',
  'mode',
  'meetingLink',
  'description',
  'topic',
  'instructions',
  'cohortId',
  'trainerId',
  'meetingPlatform',
] as const;

/** Saving a class without changing anything must not notify everyone again. */
function classDetailsDiffer(before: CourseSession, after: CourseSession): boolean {
  return CLASS_DETAIL_FIELDS.some(
    (field) => (before[field]?.valueOf() ?? null) !== (after[field]?.valueOf() ?? null)
  );
}

export async function updateSession(
  sessionId: string,
  viewer: AuthenticatedUser | string,
  input: UpdateSessionInput
): Promise<CourseSession> {
  const { session, course } = await getOwnedSession(sessionId, viewer);

  const detailsChanged = [
    input.title,
    input.scheduledDate,
    input.endsAt,
    input.mode,
    input.meetingLink,
    input.description,
    input.topic,
    input.instructions,
    input.cohortId,
    input.trainerId,
    input.meetingPlatform,
  ].some((value) => value !== undefined);

  if (detailsChanged && session.status !== 'scheduled') {
    throw new ApiError(400, 'Only scheduled classes can be edited');
  }
  if (!input.status && session.status !== 'scheduled') {
    throw new ApiError(400, 'Only scheduled classes can be rescheduled');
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
  if (input.scheduledDate && nextScheduledDate.getTime() <= Date.now()) {
    throw new ApiError(400, 'Class date and time must be in the future');
  }

  if (nextEndsAt && nextEndsAt.getTime() <= nextScheduledDate.getTime()) {
    throw new ApiError(400, 'Class end time must be after its start time');
  }

  const nextMode = input.mode ?? session.mode;
  const nextMeetingLink =
    input.meetingLink !== undefined ? input.meetingLink : session.meetingLink;

  if (detailsChanged && nextMode === 'live_online' && !nextMeetingLink) {
    throw new ApiError(400, 'A meeting link is required for an online class');
  }

  const nextCohortId = input.cohortId !== undefined ? input.cohortId : session.cohortId;
  if (detailsChanged && nextCohortId) {
    const cohort = await prisma.cohort.findFirst({ where: { id: nextCohortId, courseId: course.id } });
    if (!cohort) throw new ApiError(400, 'Selected batch does not belong to this course');
  }
  const nextTrainerId = input.trainerId !== undefined ? input.trainerId : session.trainerId;
  if (detailsChanged && nextTrainerId) {
    const assigned = nextCohortId
      ? await prisma.cohort.count({ where: { id: nextCohortId, OR: [{ trainerId: nextTrainerId }, { course: { trainerId: nextTrainerId } }] } })
      : await prisma.course.count({ where: { id: course.id, trainerId: nextTrainerId } });
    if (!assigned) throw new ApiError(400, 'Selected trainer is not assigned to this course or batch');
  } else if (detailsChanged && input.status !== 'cancelled') {
    throw new ApiError(400, 'Select a trainer assigned to this course or batch');
  }
  if (detailsChanged && nextEndsAt && nextTrainerId) {
    const conflict = await prisma.courseSession.findFirst({
      where: {
        id: { not: sessionId }, status: 'scheduled',
        scheduledDate: { lt: nextEndsAt },
        OR: [
          { trainerId: nextTrainerId, endsAt: { gt: nextScheduledDate } },
          { trainerId: nextTrainerId, endsAt: null, scheduledDate: { gte: nextScheduledDate } },
          ...(nextCohortId ? [
            { cohortId: nextCohortId, endsAt: { gt: nextScheduledDate } },
            { cohortId: nextCohortId, endsAt: null, scheduledDate: { gte: nextScheduledDate } },
          ] : []),
        ],
      }, select: { id: true },
    });
    if (conflict) throw new ApiError(409, 'The selected trainer already has a class during this time');
  }

  const updated = await prisma.courseSession.update({
    where: { id: sessionId },
    data: {
      ...(input.status !== undefined && { status: input.status }),
      ...(input.status !== undefined && {
        cancelReason: input.status === 'cancelled' ? input.cancelReason ?? null : null,
      }),
      ...(input.title !== undefined && { title: input.title }),
      ...(input.cohortId !== undefined && { cohortId: input.cohortId }),
      ...(input.trainerId !== undefined && { trainerId: input.trainerId }),
      ...(input.scheduledDate !== undefined && { scheduledDate: nextScheduledDate }),
      ...(input.endsAt !== undefined && { endsAt: nextEndsAt }),
      ...(input.mode !== undefined && { mode: input.mode }),
      ...(input.meetingLink !== undefined && { meetingLink: input.meetingLink }),
      ...(input.description !== undefined && {
        description: input.description || null,
      }),
      ...(input.topic !== undefined && { topic: input.topic || null }),
      ...(input.instructions !== undefined && { instructions: input.instructions || null }),
      ...(input.meetingPlatform !== undefined && { meetingPlatform: input.meetingPlatform }),
    },
  });

  if (input.status === 'completed' || input.status === 'cancelled') {
    // Holding or cancelling a session can finish the course's schedule, which
    // decides offline completion.
    await tryRecordCourseCompletions(session.courseId);
    try {
      await issueEligibleCertificatesForProgress(session.courseId);
    } catch (err) {
      console.error(`Automatic certificate issuance check failed for ${session.courseId}:`, err);
    }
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
      ),
      session.cohortId
    );
    if (updated.trainerId) {
      try {
        await createNotification(updated.trainerId, 'session_cancelled', `Class cancelled: ${updated.title ?? 'Class'}`, buildClassNotificationBody(course.title, updated, input.cancelReason, false));
      } catch (err) {
        console.error(`Cancellation notification failed for trainer ${updated.trainerId}:`, err);
      }
    }
  } else if (classDetailsDiffer(session, updated)) {
    await notifyEnrolledStudents(
      session.courseId,
      'class_updated',
      `Class updated: ${updated.title?.trim() || `Day ${updated.dayNumber}`}`,
      buildClassNotificationBody(course.title, updated),
      updated.cohortId
    );
    for (const trainerId of new Set([session.trainerId, updated.trainerId].filter((id): id is string => Boolean(id)))) {
      try {
        await createNotification(trainerId, 'class_updated', `Class updated: ${updated.title ?? 'Class'}`, buildClassNotificationBody(course.title, updated));
      } catch (err) {
        console.error(`Class update notification failed for trainer ${trainerId}:`, err);
      }
    }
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
  try {
    await issueEligibleCertificatesForProgress(course.id);
  } catch (err) {
    console.error(`Automatic certificate issuance check failed for ${course.id}:`, err);
  }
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
