import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

// Prisma is fully mocked: these tests never open a database connection.
const db = vi.hoisted(() => ({
  course: { findUnique: vi.fn() },
  enrollment: { count: vi.fn() },
  videoProgress: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const completion = vi.hoisted(() => ({ tryRecordCourseCompletions: vi.fn() }));
vi.mock('../progress/courseCompletion.js', () => completion);

const { upsertVideoProgress, markLessonRead, LESSON_HAS_VIDEO } =
  await import('./videoProgress.service.js');

const COURSE = {
  id: 'course-1',
  deliveryMode: 'online',
  syllabus: [
    { dayNumber: 1, youtubeVideoId: 'dQw4w9WgXcQ' },
    { dayNumber: 2, youtubeVideoId: null },
  ],
};
const T0 = new Date('2026-12-06T10:00:00Z');

beforeEach(() => {
  vi.resetAllMocks();
  db.course.findUnique.mockResolvedValue(COURSE);
  db.enrollment.count.mockResolvedValue(1);
  db.videoProgress.findUnique.mockResolvedValue(null);
  db.videoProgress.create.mockImplementation(async ({ data }) => ({ id: 'vp-1', ...data }));
  db.videoProgress.update.mockImplementation(async ({ data }) => ({ id: 'vp-1', ...data }));
});

const report = (positionSeconds: number, durationSeconds = 120, dayNumber = 1) => ({
  courseId: 'course-1',
  dayNumber,
  positionSeconds,
  durationSeconds,
});

describe('upsertVideoProgress', () => {
  it('still refuses students who are not enrolled', async () => {
    db.enrollment.count.mockResolvedValue(0);
    await expect(upsertVideoProgress('s1', report(10), T0)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(db.enrollment.count).toHaveBeenCalledWith({
      where: { studentId: 's1', courseId: 'course-1', status: { in: ['active', 'completed'] } },
    });
  });

  it('refuses a day that has no video', async () => {
    await expect(upsertVideoProgress('s1', report(10, 120, 2), T0)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(db.videoProgress.create).not.toHaveBeenCalled();
  });

  it('stores whole seconds when the player sends fractions', async () => {
    await upsertVideoProgress('s1', report(4.6, 119.7), T0);
    expect(db.videoProgress.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        lastPositionSeconds: 5,
        durationSeconds: 120,
        percentWatched: 4,
      }),
    });
  });

  it('never un-completes a completed lesson', async () => {
    db.videoProgress.findUnique.mockResolvedValue({
      id: 'vp-1',
      lastPositionSeconds: 120,
      durationSeconds: 120,
      percentWatched: 100,
      completed: true,
      updatedAt: T0,
    });
    await upsertVideoProgress('s1', report(0), new Date(T0.getTime() + 60_000));
    expect(db.videoProgress.update).toHaveBeenCalledWith({
      where: { id: 'vp-1' },
      data: expect.objectContaining({
        lastPositionSeconds: 0,
        completed: true,
        percentWatched: 100,
      }),
    });
  });

  it('writes nothing for a report ahead of real time', async () => {
    const existing = {
      id: 'vp-1',
      lastPositionSeconds: 10,
      durationSeconds: 120,
      percentWatched: 8,
      completed: false,
      updatedAt: T0,
    };
    db.videoProgress.findUnique.mockResolvedValue(existing);
    const result = await upsertVideoProgress('s1', report(60), new Date(T0.getTime() + 1000));
    expect(result).toBe(existing);
    expect(db.videoProgress.update).not.toHaveBeenCalled();
  });

  it('retries once on a create race (P2002) by updating the winning row', async () => {
    db.videoProgress.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      })
    );
    db.videoProgress.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'vp-1',
      lastPositionSeconds: 5,
      durationSeconds: 120,
      percentWatched: 4,
      completed: false,
      updatedAt: T0,
    });
    await upsertVideoProgress('s1', report(10), new Date(T0.getTime() + 5000));
    expect(db.videoProgress.update).toHaveBeenCalledTimes(1);
  });
});

describe('upsertVideoProgress → course completion', () => {
  it('checks for course completion only when a lesson newly completes', async () => {
    // 0 → 120 of 120s in one go is ahead of real time; build it up in steps.
    db.videoProgress.findUnique.mockResolvedValue({
      id: 'vp-1',
      lastPositionSeconds: 100,
      durationSeconds: 120,
      percentWatched: 84,
      completed: false,
      updatedAt: new Date(T0.getTime() - 30_000),
    });
    await upsertVideoProgress('s1', report(120), T0);
    expect(completion.tryRecordCourseCompletions).toHaveBeenCalledWith('course-1', ['s1']);
  });

  it('does not re-check for an already-completed lesson or a partial watch', async () => {
    await upsertVideoProgress('s1', report(10), T0);
    db.videoProgress.findUnique.mockResolvedValue({
      id: 'vp-1',
      lastPositionSeconds: 100,
      durationSeconds: 120,
      percentWatched: 100,
      completed: true,
      updatedAt: new Date(T0.getTime() - 30_000),
    });
    await upsertVideoProgress('s1', report(120), T0);
    expect(completion.tryRecordCourseCompletions).not.toHaveBeenCalled();
  });
});

describe('markLessonRead (text-only lessons)', () => {
  const read = (dayNumber = 2) => ({ courseId: 'course-1', dayNumber });

  it('completes a text-only lesson for an enrolled student and records course completion', async () => {
    const progress = await markLessonRead('s1', read());
    expect(db.videoProgress.create).toHaveBeenCalledWith({
      data: {
        studentId: 's1',
        courseId: 'course-1',
        dayNumber: 2,
        lastPositionSeconds: 0,
        durationSeconds: 0,
        percentWatched: 100,
        completed: true,
      },
    });
    expect(progress.completed).toBe(true);
    expect(completion.tryRecordCourseCompletions).toHaveBeenCalledWith('course-1', ['s1']);
  });

  it('only lets active or completed enrollments mark lessons (pending payment / refunded / strangers refused)', async () => {
    db.enrollment.count.mockResolvedValue(0);
    await expect(markLessonRead('s1', read())).rejects.toMatchObject({ statusCode: 403 });
    expect(db.enrollment.count).toHaveBeenCalledWith({
      where: { studentId: 's1', courseId: 'course-1', status: { in: ['active', 'completed'] } },
    });
    expect(db.videoProgress.create).not.toHaveBeenCalled();
  });

  it('refuses to manually complete a video lesson', async () => {
    await expect(markLessonRead('s1', read(1))).rejects.toMatchObject({
      statusCode: 400,
      details: { code: LESSON_HAS_VIDEO },
    });
    expect(db.videoProgress.create).not.toHaveBeenCalled();
    expect(db.videoProgress.update).not.toHaveBeenCalled();
  });

  it('refuses offline courses (attendance is their record)', async () => {
    db.course.findUnique.mockResolvedValue({ ...COURSE, deliveryMode: 'offline' });
    await expect(markLessonRead('s1', read())).rejects.toMatchObject({ statusCode: 400 });
    expect(db.videoProgress.create).not.toHaveBeenCalled();
  });

  it('404s an unknown course or day', async () => {
    await expect(markLessonRead('s1', read(9))).rejects.toMatchObject({ statusCode: 404 });
    db.course.findUnique.mockResolvedValue(null);
    await expect(markLessonRead('s1', read())).rejects.toMatchObject({ statusCode: 404 });
  });

  it('is idempotent: an already-read lesson is returned untouched', async () => {
    const existing = { id: 'vp-2', dayNumber: 2, completed: true };
    db.videoProgress.findUnique.mockResolvedValue(existing);
    await expect(markLessonRead('s1', read())).resolves.toBe(existing);
    expect(db.videoProgress.create).not.toHaveBeenCalled();
    expect(db.videoProgress.update).not.toHaveBeenCalled();
  });

  it('survives a double-click race on the first mark (P2002 → completes the winning row)', async () => {
    db.videoProgress.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      })
    );
    await expect(markLessonRead('s1', read())).resolves.toMatchObject({ completed: true });
    expect(db.videoProgress.update).toHaveBeenCalledWith({
      where: {
        studentId_courseId_dayNumber: { studentId: 's1', courseId: 'course-1', dayNumber: 2 },
      },
      data: { completed: true },
    });
  });
});

describe('reading lesson converted to a video lesson', () => {
  const READ_MARK = {
    id: 'vp-read',
    lastPositionSeconds: 0,
    durationSeconds: 0,
    percentWatched: 100,
    completed: true,
    updatedAt: new Date(T0.getTime() - 86_400_000),
  };

  it('the first video report does not inherit the read mark: the lesson restarts as unwatched', async () => {
    db.videoProgress.findUnique.mockResolvedValue(READ_MARK);
    // Judged as a first report: credited only because it's near the start.
    const progress = await upsertVideoProgress('s1', report(4), T0);
    expect(db.videoProgress.update).toHaveBeenCalledWith({
      where: { id: 'vp-read' },
      data: { lastPositionSeconds: 4, durationSeconds: 120, percentWatched: 3, completed: false },
    });
    expect(progress.completed).toBe(false);
    expect(completion.tryRecordCourseCompletions).not.toHaveBeenCalled();
  });

  it('a first report part-way into the new video is not credited (M1)', async () => {
    db.videoProgress.findUnique.mockResolvedValue(READ_MARK);
    const progress = await upsertVideoProgress('s1', report(30), T0);
    expect(progress).toMatchObject({ completed: false, percentWatched: 0, lastPositionSeconds: 30 });
  });

  it('a jump straight to the end of the new video is not credited either', async () => {
    db.videoProgress.findUnique.mockResolvedValue(READ_MARK);
    const progress = await upsertVideoProgress('s1', report(120), T0);
    expect(progress).toMatchObject({ completed: false, percentWatched: 0 });
  });

  it('a real watch row keeps its sticky completion (only read marks are reset)', async () => {
    db.videoProgress.findUnique.mockResolvedValue({
      ...READ_MARK,
      id: 'vp-watched',
      durationSeconds: 120,
      lastPositionSeconds: 120,
    });
    const progress = await upsertVideoProgress('s1', report(5), T0);
    expect(progress.completed).toBe(true);
  });

  it('video rows never store a zero duration (zero is reserved for read marks)', async () => {
    await upsertVideoProgress('s1', report(0, 0.3), T0);
    expect(db.videoProgress.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ durationSeconds: 1 }),
    });
  });
});
