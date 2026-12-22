import { describe, expect, it } from 'vitest';
import type { SyllabusDayDto, VideoProgressDto } from '@forge-loom/shared-types';
import {
  buildLessons,
  neighbours,
  parseLessonParam,
  pickCurrentLesson,
  resumePosition,
  summarizeLessons,
} from './lessons';

const SYLLABUS: SyllabusDayDto[] = [
  // Deliberately out of order: lessons must come out sorted by day.
  { dayNumber: 3, title: 'Three', youtubeVideoId: 'ccccccccccc', hasVideo: true },
  { dayNumber: 1, title: 'One', youtubeVideoId: 'aaaaaaaaaaa', hasVideo: true },
  { dayNumber: 2, title: 'Reading', hasVideo: false },
  { dayNumber: 4, title: 'Four', youtubeVideoId: 'ddddddddddd', hasVideo: true },
];

function progress(
  dayNumber: number,
  percentWatched: number,
  completed = false,
  last = 0
): VideoProgressDto {
  return {
    courseId: 'c1',
    dayNumber,
    lastPositionSeconds: last,
    durationSeconds: 100,
    percentWatched,
    completed,
    updatedAt: '2026-12-06T00:00:00Z',
  };
}

describe('buildLessons', () => {
  it('orders by day and derives each lesson state from stored progress', () => {
    const lessons = buildLessons(SYLLABUS, [progress(1, 100, true), progress(3, 40)]);
    expect(lessons.map((l) => [l.dayNumber, l.state])).toEqual([
      [1, 'completed'],
      [2, 'unread'],
      [3, 'in_progress'],
      [4, 'not_started'],
    ]);
  });

  it('a text-only lesson is a reading lesson: unread until the server says it was marked read', () => {
    const [, unread] = buildLessons(SYLLABUS, []);
    expect(unread).toMatchObject({
      kind: 'reading',
      state: 'unread',
      videoId: undefined,
      percentWatched: 0,
    });
    const [, read] = buildLessons(SYLLABUS, [progress(2, 100, true)]);
    expect(read).toMatchObject({ kind: 'reading', state: 'completed', percentWatched: 0 });
  });

  it('opening a reading lesson (an incomplete row) does not complete it', () => {
    const [, reading] = buildLessons(SYLLABUS, [progress(2, 0, false)]);
    expect(reading!.state).toBe('unread');
  });

  it('treats a day as unavailable (not a reading lesson) when the server withheld its video id', () => {
    const lessons = buildLessons(
      [{ dayNumber: 1, title: 'Locked', hasVideo: true }],
      [progress(1, 100, true)]
    );
    expect(lessons[0]).toMatchObject({
      kind: 'unavailable',
      state: 'no_video',
      videoId: undefined,
    });
  });

  it('a lesson stays completed after a rewatch lowers nothing (completion comes from the server flag)', () => {
    const [one] = buildLessons(SYLLABUS, [progress(1, 100, true, 5)]);
    expect(one!.state).toBe('completed');
  });
});

describe('reading lesson later given a video', () => {
  const readMark: VideoProgressDto = {
    ...progress(4, 100, true),
    durationSeconds: 0,
    lastPositionSeconds: 0,
  };

  it('a read mark does not complete (or part-complete) the video that replaced it', () => {
    const lessons = buildLessons(SYLLABUS, [readMark]);
    expect(lessons[3]).toMatchObject({
      kind: 'video',
      state: 'not_started',
      percentWatched: 0,
      progress: undefined,
    });
  });

  it('the same row still completes the day if it is text-only again', () => {
    const textAgain = SYLLABUS.map((d) =>
      d.dayNumber === 4 ? { dayNumber: 4, title: 'Four', hasVideo: false } : d
    );
    expect(buildLessons(textAgain, [readMark])[3]).toMatchObject({
      kind: 'reading',
      state: 'completed',
    });
  });
});

describe('pickCurrentLesson', () => {
  const lessons = buildLessons(SYLLABUS, [progress(1, 100, true)]);

  it('uses the lesson in the URL when it exists', () => {
    expect(pickCurrentLesson(lessons, 4)?.dayNumber).toBe(4);
  });

  it('falls back to the first unfinished lesson — reading lessons included — for a missing or invalid lesson', () => {
    expect(pickCurrentLesson(lessons, 99)?.dayNumber).toBe(2);
    expect(pickCurrentLesson(lessons, null)?.dayNumber).toBe(2);
    const read = buildLessons(SYLLABUS, [progress(1, 100, true), progress(2, 100, true)]);
    expect(pickCurrentLesson(read, null)?.dayNumber).toBe(3);
  });

  it('falls back to the first lesson when everything is done', () => {
    const done = buildLessons(SYLLABUS, [
      progress(1, 100, true),
      progress(2, 100, true),
      progress(3, 100, true),
      progress(4, 100, true),
    ]);
    expect(pickCurrentLesson(done, null)?.dayNumber).toBe(1);
  });

  it('handles a course with no lessons', () => {
    expect(pickCurrentLesson([], null)).toBeUndefined();
  });
});

describe('neighbours', () => {
  const lessons = buildLessons(SYLLABUS, []);

  it('steps through every lesson, including ones without video', () => {
    expect(neighbours(lessons, 1)).toMatchObject({
      index: 0,
      previous: undefined,
      next: { dayNumber: 2 },
    });
    expect(neighbours(lessons, 2)).toMatchObject({
      index: 1,
      previous: { dayNumber: 1 },
      next: { dayNumber: 3 },
    });
    expect(neighbours(lessons, 4)).toMatchObject({
      index: 3,
      previous: { dayNumber: 3 },
      next: undefined,
    });
  });

  it('has no neighbours for an unknown day', () => {
    expect(neighbours(lessons, 42)).toEqual({ index: -1, previous: undefined, next: undefined });
  });
});

describe('summarizeLessons', () => {
  it('counts video and reading lessons alike towards completed / remaining', () => {
    const summary = summarizeLessons(
      buildLessons(SYLLABUS, [progress(1, 100, true), progress(2, 100, true), progress(3, 50)])
    );
    expect(summary).toEqual({
      total: 4,
      completed: 2,
      remaining: 2,
      readingLessons: 1,
      unavailable: 0,
    });
  });
});

describe('resumePosition', () => {
  it('resumes mid-video, restarts after the end, and starts fresh with no progress', () => {
    expect(resumePosition(progress(1, 40, false, 42))).toBe(42);
    expect(resumePosition(progress(1, 100, true, 98))).toBe(0);
    expect(resumePosition(undefined)).toBe(0);
  });
});

describe('parseLessonParam', () => {
  it.each([
    ['3', 3],
    [null, null],
    ['0', null],
    ['-1', null],
    ['2.5', null],
    ['abc', null],
    ['', null],
  ])('%s → %s', (input, expected) => {
    expect(parseLessonParam(input)).toBe(expected);
  });
});
