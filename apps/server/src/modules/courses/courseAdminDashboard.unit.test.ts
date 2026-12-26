import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@forge-loom/shared-types';

const db = vi.hoisted(() => ({
  courseAdminProfile: { findUnique: vi.fn() },
  course: { findMany: vi.fn() },
  cohort: { count: vi.fn() },
  courseSession: { count: vi.fn(), findMany: vi.fn() },
  assessmentSubmission: { count: vi.fn() },
  assessment: { count: vi.fn() },
  enrollment: { findMany: vi.fn() },
  videoProgress: { findMany: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const { getCourseAdminDashboardStats } = await import('./courseAdminDashboard.service.js');

const viewer = { userId: 'owner-1', role: Role.CourseAdmin };

beforeEach(() => {
  vi.resetAllMocks();
  db.courseAdminProfile.findUnique.mockResolvedValue({ id: 'profile-1' });
  db.course.findMany.mockResolvedValue([
    {
      id: 'online-1',
      deliveryMode: 'online',
      syllabus: [
        { dayNumber: 1, youtubeVideoId: 'video-1' },
        { dayNumber: 2, youtubeVideoId: null },
      ],
    },
    {
      id: 'offline-1',
      deliveryMode: 'offline',
      syllabus: [
        { dayNumber: 1, youtubeVideoId: null },
        { dayNumber: 2, youtubeVideoId: null },
      ],
    },
  ]);
  db.cohort.count.mockResolvedValue(3);
  db.courseSession.count.mockResolvedValueOnce(4).mockResolvedValueOnce(5);
  db.assessmentSubmission.count.mockResolvedValueOnce(6).mockResolvedValueOnce(7).mockResolvedValueOnce(2);
  db.assessment.count.mockResolvedValue(8);
  db.enrollment.findMany.mockResolvedValue([
    { courseId: 'online-1', studentId: 'student-1' },
    { courseId: 'online-1', studentId: 'student-1' },
    { courseId: 'offline-1', studentId: 'student-1' },
    { courseId: 'offline-1', studentId: 'student-2' },
  ]);
  db.videoProgress.findMany.mockResolvedValue([
    { courseId: 'online-1', studentId: 'student-1', dayNumber: 1, completed: true, durationSeconds: 0 },
    { courseId: 'online-1', studentId: 'student-1', dayNumber: 2, completed: true, durationSeconds: 0 },
  ]);
  db.courseSession.findMany.mockResolvedValue([
    { id: 'held-1', courseId: 'offline-1', status: 'completed' },
    { id: 'held-2', courseId: 'offline-1', status: 'completed' },
    { id: 'cancelled-1', courseId: 'offline-1', status: 'cancelled' },
    { id: 'future-1', courseId: 'offline-1', status: 'scheduled' },
  ]);
  db.attendanceRecord.findMany.mockResolvedValue([
    { sessionId: 'held-1', studentId: 'student-1' },
    { sessionId: 'held-2', studentId: 'student-1' },
    { sessionId: 'held-1', studentId: 'student-2' },
  ]);
});

describe('Course Admin dashboard statistics', () => {
  it('uses owner-scoped counts and averages progress only for distinct active/completed course enrollments', async () => {
    const stats = await getCourseAdminDashboardStats(viewer);

    expect(stats).toEqual({
      courses: 2,
      activeBatches: 3,
      studentsEnrolled: 2,
      completionPercent: 67,
      toGrade: 6,
      completedClasses: 4,
      scheduledClasses: 5,
      classAssignments: 8,
      classSubmissions: 7,
      classWorkToGrade: 2,
    });
    expect(db.course.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { createdBy: 'profile-1' } }));
    expect(db.enrollment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ courseId: { in: ['online-1', 'offline-1'] }, status: { in: ['active', 'completed'] } }),
    }));
    expect(db.videoProgress.findMany).toHaveBeenCalledTimes(1);
    expect(db.courseSession.findMany).toHaveBeenCalledTimes(1);
    expect(db.courseSession.count).toHaveBeenNthCalledWith(1, {
      where: { courseId: { in: ['online-1', 'offline-1'] }, status: 'completed' },
    });
    expect(db.courseSession.count).toHaveBeenNthCalledWith(2, {
      where: expect.objectContaining({
        courseId: { in: ['online-1', 'offline-1'] },
        status: 'scheduled',
        scheduledDate: { gt: expect.any(Date) },
      }),
    });
    expect(db.assessmentSubmission.count.mock.calls[0]?.[0]).toMatchObject({
      where: { status: 'submitted', assessment: { courseId: { in: ['online-1', 'offline-1'] } } },
    });
    expect(db.assessmentSubmission.count.mock.calls[1]?.[0]).toMatchObject({
      where: { status: { in: ['submitted', 'graded'] }, assessment: { type: 'assignment', courseSessionId: { not: null } } },
    });
    expect(db.assessmentSubmission.count.mock.calls[2]?.[0]).toMatchObject({
      where: { status: 'submitted', assessment: { type: 'assignment', courseSessionId: { not: null } } },
    });
  });

  it('returns zeroes for an owner with no courses', async () => {
    db.course.findMany.mockResolvedValue([]);
    await expect(getCourseAdminDashboardStats(viewer)).resolves.toEqual({
      courses: 0,
      activeBatches: 0,
      studentsEnrolled: 0,
      completionPercent: 0,
      toGrade: 0,
      completedClasses: 0,
      scheduledClasses: 0,
      classAssignments: 0,
      classSubmissions: 0,
      classWorkToGrade: 0,
    });
    expect(db.enrollment.findMany).not.toHaveBeenCalled();
  });

  it('rejects non Course Admin viewers', async () => {
    await expect(getCourseAdminDashboardStats({ userId: 'trainer-1', role: Role.Trainer })).rejects.toMatchObject({ statusCode: 403 });
    expect(db.courseAdminProfile.findUnique).not.toHaveBeenCalled();
  });

  it('scopes the summary to the current Course Admin profile', async () => {
    db.courseAdminProfile.findUnique.mockResolvedValue({ id: 'profile-2' });
    db.course.findMany.mockResolvedValue([]);
    await getCourseAdminDashboardStats({ userId: 'owner-2', role: Role.CourseAdmin });
    expect(db.courseAdminProfile.findUnique).toHaveBeenCalledWith({
      where: { userId: 'owner-2' },
      select: { id: true },
    });
    expect(db.course.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { createdBy: 'profile-2' } }));
  });
});
