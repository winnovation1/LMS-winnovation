import { beforeEach, describe, expect, it, vi } from 'vitest';

// Prisma is fully mocked: these tests never open a database connection.
const db = vi.hoisted(() => ({
  course: { findUnique: vi.fn() },
  videoProgress: { findMany: vi.fn() },
  courseSession: { findMany: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
  enrollment: { findMany: vi.fn(), updateMany: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const {
  completionFrom,
  countsAsLessonDone,
  offlineAttendance,
  loadCompletions,
  recordCourseCompletions,
  tryRecordCourseCompletions,
} = await import('./courseCompletion.js');

/** Days 1..n; `videoDays` lists the ones that have a video. */
function course(deliveryMode: 'online' | 'offline', days: number, videoDays: number[] = []) {
  return {
    id: 'course-1',
    deliveryMode,
    syllabus: Array.from({ length: days }, (_, i) => ({
      dayNumber: i + 1,
      youtubeVideoId: videoDays.includes(i + 1) ? `video${i + 1}xxxx` : null,
    })),
  } as never;
}

const watched = (studentId: string, dayNumber: number) => ({
  studentId,
  dayNumber,
  completed: true,
  durationSeconds: 300,
});
const read = (studentId: string, dayNumber: number) => ({
  studentId,
  dayNumber,
  completed: true,
  durationSeconds: 0,
});

beforeEach(() => {
  vi.resetAllMocks();
  db.videoProgress.findMany.mockResolvedValue([]);
  db.courseSession.findMany.mockResolvedValue([]);
  db.attendanceRecord.findMany.mockResolvedValue([]);
  db.enrollment.findMany.mockResolvedValue([]);
  db.enrollment.updateMany.mockResolvedValue({ count: 1 });
});

describe('completionFrom', () => {
  it('floors the percentage and is complete only at 100%', () => {
    expect(completionFrom(199, 200)).toEqual({
      modulesCompleted: 199,
      modulesTotal: 200,
      percent: 99,
      isComplete: false,
    });
    expect(completionFrom(3, 3)).toMatchObject({ percent: 100, isComplete: true });
  });

  it('never calls an empty course complete', () => {
    expect(completionFrom(0, 0)).toEqual({
      modulesCompleted: 0,
      modulesTotal: 0,
      percent: 0,
      isComplete: false,
    });
  });

  it('clamps a count above the total to the total', () => {
    expect(completionFrom(5, 3)).toMatchObject({ modulesCompleted: 3, percent: 100 });
  });
});

describe('countsAsLessonDone (reading lessons later given a video)', () => {
  const textDay = { youtubeVideoId: null };
  const videoDay = { youtubeVideoId: 'dQw4w9WgXcQ' };

  it('a read mark completes a text-only day', () => {
    expect(countsAsLessonDone(textDay, { completed: true, durationSeconds: 0 })).toBe(true);
  });

  it('a read mark does NOT complete a day that now has a video', () => {
    expect(countsAsLessonDone(videoDay, { completed: true, durationSeconds: 0 })).toBe(false);
  });

  it('a watched video completes its day, and still counts if the video is later removed', () => {
    expect(countsAsLessonDone(videoDay, { completed: true, durationSeconds: 300 })).toBe(true);
    expect(countsAsLessonDone(textDay, { completed: true, durationSeconds: 300 })).toBe(true);
  });

  it('an incomplete row never counts', () => {
    expect(countsAsLessonDone(textDay, { completed: false, durationSeconds: 0 })).toBe(false);
    expect(countsAsLessonDone(videoDay, { completed: false, durationSeconds: 300 })).toBe(false);
  });
});

describe('loadCompletions — online', () => {
  it('counts watched videos and read text lessons on the current syllabus, per student', async () => {
    db.videoProgress.findMany.mockResolvedValue([watched('a', 1), read('a', 2), watched('b', 1)]);
    const result = await loadCompletions(course('online', 2, [1]), ['a', 'b', 'c']);
    expect(db.videoProgress.findMany).toHaveBeenCalledWith({
      where: {
        courseId: 'course-1',
        studentId: { in: ['a', 'b', 'c'] },
        completed: true,
        dayNumber: { in: [1, 2] },
      },
      select: { studentId: true, dayNumber: true, completed: true, durationSeconds: true },
    });
    expect(result.get('a')).toMatchObject({ modulesCompleted: 2, isComplete: true });
    expect(result.get('b')).toMatchObject({ modulesCompleted: 1, percent: 50, isComplete: false });
    expect(result.get('c')).toMatchObject({ modulesCompleted: 0, isComplete: false });
    expect(db.attendanceRecord.findMany).not.toHaveBeenCalled();
  });

  it('a lesson converted from reading to video drops out of completion until watched', async () => {
    // Day 2 was read while text-only; it now has a video.
    db.videoProgress.findMany.mockResolvedValue([watched('a', 1), read('a', 2)]);
    const result = await loadCompletions(course('online', 2, [1, 2]), ['a']);
    expect(result.get('a')).toMatchObject({ modulesCompleted: 1, percent: 50, isComplete: false });
  });

  it('makes no queries for an empty roster or a course without lessons', async () => {
    await loadCompletions(course('online', 2), []);
    await loadCompletions(course('online', 0), ['a']);
    expect(db.videoProgress.findMany).not.toHaveBeenCalled();
  });
});

describe('offlineAttendance (the 80% policy)', () => {
  it('meets the threshold at exactly 80% of held sessions, with nothing left scheduled', () => {
    expect(offlineAttendance(4, 5, 0)).toEqual({
      attended: 4,
      held: 5,
      remaining: 0,
      percent: 80,
      meetsThreshold: true,
    });
  });

  it('just under 80% does not', () => {
    expect(offlineAttendance(7, 9, 0)).toMatchObject({ percent: 77, meetsThreshold: false });
  });

  it('zero held sessions is never eligible', () => {
    expect(offlineAttendance(0, 0, 0)).toMatchObject({ percent: 0, meetsThreshold: false });
  });

  it('not while sessions are still scheduled, even with perfect attendance so far', () => {
    expect(offlineAttendance(1, 1, 9)).toMatchObject({ percent: 100, meetsThreshold: false });
  });
});

describe('loadCompletions — offline', () => {
  it('uses held sessions only: cancelled are excluded, scheduled are not held, videos are ignored', async () => {
    db.courseSession.findMany.mockResolvedValue([
      { id: 's1', status: 'completed' },
      { id: 's2', status: 'completed' },
      { id: 's3', status: 'completed' },
      { id: 's4', status: 'completed' },
      { id: 's5', status: 'completed' },
      { id: 's6', status: 'cancelled' },
    ]);
    db.attendanceRecord.findMany.mockResolvedValue(
      ['s1', 's2', 's3', 's4'].map((sessionId) => ({ studentId: 'a', sessionId }))
    );
    const result = await loadCompletions(course('offline', 6), ['a', 'b']);

    expect(db.attendanceRecord.findMany).toHaveBeenCalledWith({
      where: {
        sessionId: { in: ['s1', 's2', 's3', 's4', 's5'] },
        studentId: { in: ['a', 'b'] },
        status: { in: ['present', 'excused'] },
      },
      select: { studentId: true, sessionId: true },
    });
    expect(result.get('a')).toMatchObject({
      isComplete: true,
      attendance: { attended: 4, held: 5, remaining: 0, percent: 80, meetsThreshold: true },
    });
    expect(result.get('b')).toMatchObject({ isComplete: false, attendance: { attended: 0 } });
    expect(db.videoProgress.findMany).not.toHaveBeenCalled();
  });

  it('a course with nothing held yet is not complete for anyone', async () => {
    db.courseSession.findMany.mockResolvedValue([{ id: 's1', status: 'scheduled' }]);
    const result = await loadCompletions(course('offline', 1), ['a']);
    expect(db.attendanceRecord.findMany).not.toHaveBeenCalled();
    expect(result.get('a')).toMatchObject({
      isComplete: false,
      attendance: { held: 0, remaining: 1 },
    });
  });
});

describe('recordCourseCompletions', () => {
  const now = new Date('2026-12-07T12:00:00Z');

  it('online: moves only ACTIVE enrollments of students who finished, keeping others untouched', async () => {
    db.course.findUnique.mockResolvedValue(course('online', 2, [1]));
    db.enrollment.findMany.mockResolvedValue([{ id: 'enr-s', studentId: 's' }]);
    db.videoProgress.findMany.mockResolvedValue([watched('s', 1), read('s', 2)]);
    await expect(recordCourseCompletions('course-1', ['s'], now)).resolves.toBe(1);
    expect(db.enrollment.findMany).toHaveBeenCalledWith({
      where: { courseId: 'course-1', status: 'active', studentId: { in: ['s'] } },
      select: { id: true, studentId: true },
    });
    expect(db.enrollment.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['enr-s'] }, status: 'active' },
      data: { status: 'completed', completedAt: now },
    });
  });

  it('does nothing while lessons remain', async () => {
    db.course.findUnique.mockResolvedValue(course('online', 2));
    db.enrollment.findMany.mockResolvedValue([{ id: 'enr-s', studentId: 's' }]);
    db.videoProgress.findMany.mockResolvedValue([read('s', 1)]);
    await expect(recordCourseCompletions('course-1', ['s'])).resolves.toBe(0);
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('offline: completes everyone on the course who meets the attendance policy', async () => {
    db.course.findUnique.mockResolvedValue(course('offline', 1));
    db.enrollment.findMany.mockResolvedValue([
      { id: 'enr-a', studentId: 'a' },
      { id: 'enr-b', studentId: 'b' },
    ]);
    db.courseSession.findMany.mockResolvedValue([{ id: 's1', status: 'completed' }]);
    db.attendanceRecord.findMany.mockResolvedValue([{ studentId: 'a', sessionId: 's1' }]);
    await recordCourseCompletions('course-1', undefined, now);
    expect(db.enrollment.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['enr-a'] }, status: 'active' },
      data: { status: 'completed', completedAt: now },
    });
  });

  it('makes no writes when there are no active enrollments', async () => {
    db.course.findUnique.mockResolvedValue(course('online', 1));
    await expect(recordCourseCompletions('course-1')).resolves.toBe(0);
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('the best-effort wrapper swallows failures so a save never fails because of it', async () => {
    db.course.findUnique.mockRejectedValue(new Error('db down'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(tryRecordCourseCompletions('course-1', ['s'])).resolves.toBeUndefined();
    spy.mockRestore();
  });
});
