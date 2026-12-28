import { Prisma, type VideoProgress } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import type { MarkLessonReadInput, UpsertVideoProgressInput } from './videoProgress.validation.js';
import { tryRecordCourseCompletions } from '../progress/courseCompletion.js';
import { decideProgressUpdate } from './videoProgress.policy.js';
import { issueEligibleCertificatesForProgress } from '../certificates/certificate.service.js';

export const LESSON_HAS_VIDEO = 'LESSON_HAS_VIDEO';

export async function upsertVideoProgress(
  studentId: string,
  input: UpsertVideoProgressInput,
  now: Date = new Date()
): Promise<VideoProgress> {
  const course = await prisma.course.findUnique({
    where: { id: input.courseId },
    include: { syllabus: true },
  });
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }

  const enrolledCount = await prisma.enrollment.count({
    where: { studentId, courseId: input.courseId, status: { in: ['active', 'completed'] } },
  });
  if (enrolledCount === 0) {
    throw new ApiError(403, 'You are not enrolled in this course');
  }

  const day = course.syllabus.find((d) => d.dayNumber === input.dayNumber);
  if (!day) {
    throw new ApiError(404, `No syllabus day ${input.dayNumber} on this course`);
  }
  if (!day.youtubeVideoId) {
    throw new ApiError(400, `Day ${input.dayNumber} has no video to track`);
  }

  let result: { progress: VideoProgress; newlyCompleted: boolean };
  try {
    result = await applyReport(studentId, input, now);
  } catch (err) {
    // Two first-ever reports for the same lesson raced to create the row —
    // the loser re-reads and applies its report to the winner's row.
    if (isUniqueViolation(err)) {
      result = await applyReport(studentId, input, now);
    } else {
      throw err;
    }
  }

  if (result.newlyCompleted) await tryRecordCourseCompletions(input.courseId, [studentId]);
  try {
    await issueEligibleCertificatesForProgress(input.courseId, [studentId]);
  } catch (err) {
    console.error(`Automatic certificate issuance check failed for ${input.courseId}:`, err);
  }
  return result.progress;
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

async function applyReport(
  studentId: string,
  input: UpsertVideoProgressInput,
  now: Date
): Promise<{ progress: VideoProgress; newlyCompleted: boolean }> {
  const key = {
    studentId_courseId_dayNumber: {
      studentId,
      courseId: input.courseId,
      dayNumber: input.dayNumber,
    },
  };
  const existing = await prisma.videoProgress.findUnique({ where: key });
  // A "mark as read" row (durationSeconds 0) from when this day was text-only
  // says nothing about the video it has now: judge the report as the first
  // one, so the video must actually be watched. The row is then overwritten
  // with real watch progress (completed only once the policy says so).
  const previous = existing && existing.durationSeconds === 0 ? null : existing;

  const decision = decideProgressUpdate(
    previous,
    { positionSeconds: input.positionSeconds, durationSeconds: input.durationSeconds },
    now
  );

  if (decision.kind === 'ignore' && existing) {
    return { progress: existing, newlyCompleted: false };
  }
  if (decision.kind === 'ignore') {
    // Unreachable: without a stored row there's no clock to be ahead of.
    throw new ApiError(500, 'Unexpected progress state');
  }

  const progress = existing
    ? await prisma.videoProgress.update({ where: { id: existing.id }, data: decision.values })
    : await prisma.videoProgress.create({
        data: {
          studentId,
          courseId: input.courseId,
          dayNumber: input.dayNumber,
          ...decision.values,
        },
      });
  return { progress, newlyCompleted: progress.completed && !previous?.completed };
}

/**
 * "Mark as read" for a text-only lesson (an online syllabus day with no
 * video). This is the student's own acknowledgement, not proof of reading —
 * there's nothing to verify it against. Stored in the same VideoProgress row
 * as video lessons (completed=true, durationSeconds=0 marks it as a reading
 * lesson), so course completion needs no schema change.
 *
 * Only the enrolled student (active or completed enrollment) can mark their
 * own lessons; video lessons are refused — those complete only by watching.
 * Idempotent, and completion is never undone.
 */
export async function markLessonRead(
  studentId: string,
  input: MarkLessonReadInput
): Promise<VideoProgress> {
  const course = await prisma.course.findUnique({
    where: { id: input.courseId },
    include: { syllabus: true },
  });
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }

  const enrolledCount = await prisma.enrollment.count({
    where: { studentId, courseId: input.courseId, status: { in: ['active', 'completed'] } },
  });
  if (enrolledCount === 0) {
    throw new ApiError(403, 'You are not enrolled in this course');
  }

  if (course.deliveryMode !== 'online') {
    throw new ApiError(400, 'Lessons on offline courses are tracked through session attendance.');
  }

  const day = course.syllabus.find((d) => d.dayNumber === input.dayNumber);
  if (!day) {
    throw new ApiError(404, `No syllabus day ${input.dayNumber} on this course`);
  }
  if (day.youtubeVideoId) {
    throw new ApiError(400, 'Video lessons are completed by watching the video, not by marking them read.', {
      code: LESSON_HAS_VIDEO,
    });
  }

  const key = {
    studentId_courseId_dayNumber: { studentId, courseId: input.courseId, dayNumber: input.dayNumber },
  };
  const existing = await prisma.videoProgress.findUnique({ where: key });
  if (existing?.completed) {
    return existing;
  }

  let progress: VideoProgress;
  try {
    progress = await writeReadMarker(studentId, input, existing);
  } catch (err) {
    // A double click raced to create the row: the other request already did it.
    if (!existing && isUniqueViolation(err)) {
      progress = await prisma.videoProgress.update({ where: key, data: { completed: true } });
    } else {
      throw err;
    }
  }

  await tryRecordCourseCompletions(input.courseId, [studentId]);
  try {
    await issueEligibleCertificatesForProgress(input.courseId, [studentId]);
  } catch (err) {
    console.error(`Automatic certificate issuance check failed for ${input.courseId}:`, err);
  }
  return progress;
}

function writeReadMarker(
  studentId: string,
  input: MarkLessonReadInput,
  existing: VideoProgress | null
): Promise<VideoProgress> {
  if (existing) {
    // A row from when this day had a video: keep its watch data, just complete it.
    return prisma.videoProgress.update({ where: { id: existing.id }, data: { completed: true } });
  }
  return prisma.videoProgress.create({
    data: {
      studentId,
      courseId: input.courseId,
      dayNumber: input.dayNumber,
      lastPositionSeconds: 0,
      durationSeconds: 0,
      percentWatched: 100,
      completed: true,
    },
  });
}

export async function listVideoProgress(
  studentId: string,
  courseId: string
): Promise<VideoProgress[]> {
  return prisma.videoProgress.findMany({ where: { studentId, courseId } });
}
