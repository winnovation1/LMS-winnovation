import { beforeEach, describe, expect, it, vi } from 'vitest';

// Prisma is fully mocked: these tests never open a database connection.
const db = vi.hoisted(() => ({
  course: { findUnique: vi.fn() },
  courseAdminProfile: { findUnique: vi.fn() },
  videoProgress: { findMany: vi.fn() },
  courseSession: { findMany: vi.fn(), findFirst: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
  assessment: { findFirst: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const { getStudentCourseProgress } = await import('./courseProgress.service.js');

function onlineCourse(days: number) {
  return {
    id: 'course-1',
    deliveryMode: 'online',
    trainerId: null,
    createdBy: 'admin-profile',
    syllabus: Array.from({ length: days }, (_, i) => ({ dayNumber: i + 1 })),
  };
}

// Text-only days (no video), each completed by a read mark.
const readRow = (dayNumber: number) => ({
  studentId: 's1',
  dayNumber,
  completed: true,
  durationSeconds: 0,
});

beforeEach(() => {
  vi.resetAllMocks();
  db.assessment.findFirst.mockResolvedValue(null);
});

describe('getStudentCourseProgress (online)', () => {
  it('counts only completed lessons that are on the current syllabus', async () => {
    db.course.findUnique.mockResolvedValue(onlineCourse(3));
    db.videoProgress.findMany.mockResolvedValue([readRow(1), readRow(2)]);
    const result = await getStudentCourseProgress('s1', 'course-1', {
      userId: 's1',
      role: 'student',
    });
    expect(db.videoProgress.findMany).toHaveBeenCalledWith({
      where: {
        courseId: 'course-1',
        studentId: { in: ['s1'] },
        completed: true,
        dayNumber: { in: [1, 2, 3] },
      },
      select: { studentId: true, dayNumber: true, completed: true, durationSeconds: true },
    });
    expect(result).toMatchObject({ modulesCompleted: 2, modulesTotal: 3, overallPercent: 66 });
  });

  it('does not show 100% until every lesson is complete', async () => {
    db.course.findUnique.mockResolvedValue(onlineCourse(200));
    db.videoProgress.findMany.mockResolvedValue(
      Array.from({ length: 199 }, (_, i) => readRow(i + 1))
    );
    const result = await getStudentCourseProgress('s1', 'course-1', {
      userId: 's1',
      role: 'student',
    });
    expect(result.overallPercent).toBe(99);
  });

  it('still refuses other students', async () => {
    db.course.findUnique.mockResolvedValue(onlineCourse(3));
    db.courseAdminProfile.findUnique.mockResolvedValue(null);
    await expect(
      getStudentCourseProgress('s1', 'course-1', { userId: 's2', role: 'student' })
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});
