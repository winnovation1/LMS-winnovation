import type { SyllabusDayDto, VideoProgressDto } from '@forge-loom/shared-types';

// Pure lesson/navigation logic for the course player — no React, no I/O, so
// it's unit-tested directly (lessons.unit.test.ts).

/**
 * What kind of lesson a syllabus day is:
 * - video: has a video the viewer may play; completes by verified watching.
 * - reading: text only (no video on the server); completes when the student
 *   marks it read.
 * - unavailable: the server says there's a video but didn't send its id
 *   (the viewer may not play it). Can't be completed here.
 */
export type LessonKind = 'video' | 'reading' | 'unavailable';

/**
 * - completed: from the server's completed flag (videos and read lessons).
 * - in_progress / not_started: video lessons.
 * - unread: a reading lesson not yet marked read.
 * - no_video: an unavailable lesson.
 */
export type LessonState = 'completed' | 'in_progress' | 'not_started' | 'unread' | 'no_video';

export interface Lesson {
  dayNumber: number;
  title: string;
  description?: string;
  kind: LessonKind;
  /** Present only when the server sent it, i.e. the viewer may play it. */
  videoId?: string;
  state: LessonState;
  /** Verified watch progress (see videoProgress.policy.ts on the server); 0 unless a video. */
  percentWatched: number;
  progress?: VideoProgressDto;
}

function kindOf(day: SyllabusDayDto): LessonKind {
  if (day.youtubeVideoId) return 'video';
  // Older servers don't send hasVideo; without an id there's nothing to play.
  return day.hasVideo ? 'unavailable' : 'reading';
}

export function buildLessons(
  syllabus: SyllabusDayDto[],
  progress: VideoProgressDto[] | undefined
): Lesson[] {
  const byDay = new Map((progress ?? []).map((entry) => [entry.dayNumber, entry]));
  return [...syllabus]
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((day) => {
      const kind = kindOf(day);
      // A "mark as read" row (durationSeconds 0) from when a video day was
      // text-only doesn't count towards its video — same rule as the server.
      const stored = byDay.get(day.dayNumber);
      const entry = kind === 'video' && stored?.durationSeconds === 0 ? undefined : stored;
      let state: LessonState;
      if (kind === 'unavailable') state = 'no_video';
      else if (entry?.completed) state = 'completed';
      else if (kind === 'reading') state = 'unread';
      else if (entry && entry.percentWatched > 0) state = 'in_progress';
      else state = 'not_started';
      return {
        dayNumber: day.dayNumber,
        title: day.title,
        description: day.description,
        kind,
        videoId: kind === 'video' ? (day.youtubeVideoId ?? undefined) : undefined,
        state,
        percentWatched: kind === 'video' ? (entry?.percentWatched ?? 0) : 0,
        progress: entry,
      };
    });
}

/**
 * The lesson to show: the one in the URL if it exists; otherwise where the
 * student should pick up — the first lesson (video or reading) not yet
 * completed — or the first lesson when everything's done.
 */
export function pickCurrentLesson(lessons: Lesson[], requested: number | null): Lesson | undefined {
  if (requested !== null) {
    const match = lessons.find((lesson) => lesson.dayNumber === requested);
    if (match) return match;
  }
  return (
    lessons.find(
      (lesson) =>
        lesson.state === 'in_progress' ||
        lesson.state === 'not_started' ||
        lesson.state === 'unread'
    ) ?? lessons[0]
  );
}

export function neighbours(
  lessons: Lesson[],
  dayNumber: number
): { previous?: Lesson; next?: Lesson; index: number } {
  const index = lessons.findIndex((lesson) => lesson.dayNumber === dayNumber);
  return {
    index,
    previous: index > 0 ? lessons[index - 1] : undefined,
    next: index >= 0 ? lessons[index + 1] : undefined,
  };
}

export interface LessonSummary {
  total: number;
  completed: number;
  /** Lessons still to finish, video or reading (matches the server's course total). */
  remaining: number;
  readingLessons: number;
  /** Lessons the viewer can't complete here (video withheld). */
  unavailable: number;
}

export function summarizeLessons(lessons: Lesson[]): LessonSummary {
  const completed = lessons.filter((lesson) => lesson.state === 'completed').length;
  return {
    total: lessons.length,
    completed,
    remaining: lessons.length - completed,
    readingLessons: lessons.filter((lesson) => lesson.kind === 'reading').length,
    unavailable: lessons.filter((lesson) => lesson.kind === 'unavailable').length,
  };
}

/**
 * Where to start a lesson's video: where the student left off, unless they
 * had reached the very end — then a rewatch starts from the beginning.
 */
export function resumePosition(entry: VideoProgressDto | undefined): number {
  if (!entry) return 0;
  const nearEnd =
    entry.durationSeconds > 0 && entry.lastPositionSeconds >= entry.durationSeconds - 5;
  return nearEnd ? 0 : entry.lastPositionSeconds;
}

/** Parses ?lesson=N; anything else is "not specified". */
export function parseLessonParam(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
}
