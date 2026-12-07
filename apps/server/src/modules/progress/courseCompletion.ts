import type { CourseSession, SyllabusDay, VideoProgress } from '@prisma/client';
import { OFFLINE_MIN_ATTENDANCE_PERCENT } from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import type { CourseWithSyllabus } from '../courses/courseAccess.js';

/**
 * Course completion, derived only from stored records — never from a
 * percentage the client sends. One implementation shared by the student's
 * progress rollup, the trainer/owner roster, certificate eligibility and
 * the student's Certifications page, so they can't disagree.
 *
 *  - online: every lesson on the CURRENT syllabus done. Video lessons
 *    complete through verified watching (videoProgress.policy); text-only
 *    lessons when the student marks them read. A "read" mark never satisfies
 *    a lesson that has since been given a video (see countsAsLessonDone).
 *  - offline: attendance. Progress is attended sessions out of the syllabus
 *    days (unchanged); "complete" means the attendance policy is met (see
 *    offlineAttendance). Watching videos never counts as attendance.
 */
export interface AttendanceSummary {
  /** Held sessions the student attended (present or excused). */
  attended: number;
  /** Sessions actually held (status "completed"). Cancelled ones never count. */
  held: number;
  /** Sessions still "scheduled" (not yet held, or not yet marked). */
  remaining: number;
  /** attended / held, floored; 0 when nothing has been held. */
  percent: number;
  meetsThreshold: boolean;
}

export interface CourseCompletion {
  modulesCompleted: number;
  modulesTotal: number;
  percent: number;
  isComplete: boolean;
  /** Offline courses only. */
  attendance?: AttendanceSummary;
}

export function completionFrom(completed: number, total: number): CourseCompletion {
  const modulesCompleted = Math.max(0, Math.min(completed, total));
  return {
    modulesCompleted,
    modulesTotal: total,
    // Floor, not round: 199 of 200 lessons must not display as 100%.
    percent: total > 0 ? Math.floor((modulesCompleted / total) * 100) : 0,
    // A course with no lessons can't be "complete".
    isComplete: total > 0 && modulesCompleted >= total,
  };
}

/**
 * Whether a stored progress row completes its syllabus day.
 *
 * "Mark as read" rows are stored with durationSeconds = 0; every row written
 * from a video report has durationSeconds >= 1 (videoProgress.policy). So a
 * day that has a video only counts a completed row with a real duration — a
 * read mark left over from when the day was text-only does not. Nothing is
 * rewritten: if the video is removed again, the read mark counts again.
 */
export function countsAsLessonDone(
  day: Pick<SyllabusDay, 'youtubeVideoId'>,
  row: Pick<VideoProgress, 'completed' | 'durationSeconds'>
): boolean {
  if (!row.completed) return false;
  return day.youtubeVideoId ? row.durationSeconds > 0 : true;
}

/**
 * The offline attendance policy:
 *  - attended = present or excused, on sessions actually held;
 *  - cancelled sessions are excluded entirely; scheduled ones aren't held;
 *  - at least OFFLINE_MIN_ATTENDANCE_PERCENT of held sessions attended;
 *  - zero held sessions → not met;
 *  - and no sessions still scheduled, so nobody qualifies after day one of
 *    a ten-day course (a certificate is for finishing the course).
 */
export function offlineAttendance(
  attended: number,
  held: number,
  remaining: number
): AttendanceSummary {
  const safeAttended = Math.max(0, Math.min(attended, held));
  return {
    attended: safeAttended,
    held,
    remaining,
    percent: held > 0 ? Math.floor((safeAttended / held) * 100) : 0,
    // Integer comparison: no floating-point edge at exactly 80%.
    meetsThreshold:
      held > 0 && remaining === 0 && safeAttended * 100 >= OFFLINE_MIN_ATTENDANCE_PERCENT * held,
  };
}

/** Completion for each of the given students on one course (two queries at most). */
export async function loadCompletions(
  course: CourseWithSyllabus,
  studentIds: string[]
): Promise<Map<string, CourseCompletion>> {
  const total = course.syllabus.length;
  if (course.deliveryMode === 'offline') {
    return loadOfflineCompletions(course, studentIds, total);
  }

  const doneByStudent = new Map<string, number>();
  if (studentIds.length > 0 && total > 0) {
    const dayByNumber = new Map(course.syllabus.map((day) => [day.dayNumber, day]));
    // Only lessons on the syllabus right now count; a stray row for a
    // removed day must not push a student over the line.
    const rows = await prisma.videoProgress.findMany({
      where: {
        courseId: course.id,
        studentId: { in: studentIds },
        completed: true,
        dayNumber: { in: [...dayByNumber.keys()] },
      },
      select: { studentId: true, dayNumber: true, completed: true, durationSeconds: true },
    });
    for (const row of rows) {
      const day = dayByNumber.get(row.dayNumber);
      if (day && countsAsLessonDone(day, row)) {
        doneByStudent.set(row.studentId, (doneByStudent.get(row.studentId) ?? 0) + 1);
      }
    }
  }

  return new Map(studentIds.map((id) => [id, completionFrom(doneByStudent.get(id) ?? 0, total)]));
}

async function loadOfflineCompletions(
  course: CourseWithSyllabus,
  studentIds: string[],
  total: number
): Promise<Map<string, CourseCompletion>> {
  let sessions: Pick<CourseSession, 'id' | 'status'>[] = [];
  const attendedByStudent = new Map<string, number>();

  if (studentIds.length > 0) {
    sessions = await prisma.courseSession.findMany({
      where: { courseId: course.id },
      select: { id: true, status: true },
    });
    const heldIds = sessions.filter((s) => s.status === 'completed').map((s) => s.id);
    if (heldIds.length > 0) {
      const records = await prisma.attendanceRecord.findMany({
        where: {
          sessionId: { in: heldIds },
          studentId: { in: studentIds },
          status: { in: ['present', 'excused'] },
        },
        select: { studentId: true, sessionId: true },
      });
      // (sessionId, studentId) is unique, so each record is one distinct session.
      for (const record of records) {
        attendedByStudent.set(record.studentId, (attendedByStudent.get(record.studentId) ?? 0) + 1);
      }
    }
  }

  const held = sessions.filter((s) => s.status === 'completed').length;
  const remaining = sessions.filter((s) => s.status === 'scheduled').length;

  return new Map(
    studentIds.map((id) => {
      const attended = attendedByStudent.get(id) ?? 0;
      const attendance = offlineAttendance(attended, held, remaining);
      return [
        id,
        { ...completionFrom(attended, total), isComplete: attendance.meetsThreshold, attendance },
      ];
    })
  );
}

export async function loadCompletion(
  course: CourseWithSyllabus,
  studentId: string
): Promise<CourseCompletion> {
  const completions = await loadCompletions(course, [studentId]);
  return completions.get(studentId) ?? completionFrom(0, course.syllabus.length);
}

/**
 * Records course completion on enrollments: moves ACTIVE enrollments whose
 * students now meet the course's completion rule to "completed". Called after
 * a lesson newly completes (online, one student) and after attendance is
 * marked or a session's status changes (offline, whole course).
 *
 * One-way and idempotent: never touches pending, refunded or already
 * completed enrollments, and never reverts a completion. Issuing a
 * certificate is a separate, manual step.
 */
export async function recordCourseCompletions(
  courseId: string,
  studentIds?: string[],
  now: Date = new Date()
): Promise<number> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: { syllabus: true },
  });
  if (!course) return 0;

  const active = await prisma.enrollment.findMany({
    where: {
      courseId,
      status: 'active',
      ...(studentIds && { studentId: { in: studentIds } }),
    },
    select: { id: true, studentId: true },
  });
  if (active.length === 0) return 0;

  const completions = await loadCompletions(course, [...new Set(active.map((e) => e.studentId))]);
  const done = active.filter((e) => completions.get(e.studentId)?.isComplete);
  if (done.length === 0) return 0;

  const { count } = await prisma.enrollment.updateMany({
    where: { id: { in: done.map((e) => e.id) }, status: 'active' },
    data: { status: 'completed', completedAt: now },
  });
  return count;
}

/** Best-effort wrapper: saving progress or attendance must not fail because this did. */
export async function tryRecordCourseCompletions(
  courseId: string,
  studentIds?: string[]
): Promise<void> {
  try {
    await recordCourseCompletions(courseId, studentIds);
  } catch (err) {
    console.error(`Couldn't record course completion on ${courseId}:`, err);
  }
}
