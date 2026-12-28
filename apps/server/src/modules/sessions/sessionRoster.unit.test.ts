import { beforeEach, describe, expect, it, vi } from 'vitest';

// Prisma is fully mocked: these tests never open a database connection.
const db = vi.hoisted(() => ({
  course: { findUnique: vi.fn() },
  courseAdminProfile: { findUnique: vi.fn() },
  enrollment: { findMany: vi.fn() },
  user: { findMany: vi.fn() },
  videoProgress: { findMany: vi.fn() },
  certificate: { findMany: vi.fn() },
  courseSession: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  studentProfile: { findMany: vi.fn() },
  cohortMember: { findMany: vi.fn() },
  assessment: { findMany: vi.fn() },
  assessmentSubmission: { findMany: vi.fn() },
  attendanceRecord: { upsert: vi.fn() },
  $transaction: vi.fn(async (
    operation: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>)
  ) => typeof operation === 'function' ? operation(db) : Promise.all(operation)),
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));
vi.mock('../notifications/notification.service.js', () => ({ createNotification: vi.fn() }));

const completion = vi.hoisted(() => ({ tryRecordCourseCompletions: vi.fn() }));
vi.mock('../progress/courseCompletion.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../progress/courseCompletion.js')>()),
  tryRecordCourseCompletions: completion.tryRecordCourseCompletions,
}));

const { getRoster, markAttendance, updateSession } = await import('./session.service.js');

const COURSE = {
  id: 'course-1',
  deliveryMode: 'online',
  trainerId: 'trainer-1',
  createdBy: 'admin-profile-1',
  syllabus: [{ dayNumber: 1 }, { dayNumber: 2 }],
};

beforeEach(() => {
  vi.resetAllMocks();
  db.course.findUnique.mockResolvedValue(COURSE);
  db.courseAdminProfile.findUnique.mockResolvedValue(null);
  db.enrollment.findMany.mockResolvedValue([
    { id: 'enr-1', studentId: 'stu-1', status: 'active' },
    { id: 'enr-2', studentId: 'stu-2', status: 'completed' },
  ]);
  db.user.findMany.mockResolvedValue([
    { id: 'stu-1', email: 'one@example.com' },
    { id: 'stu-2', email: 'two@example.com' },
  ]);
  db.videoProgress.findMany.mockResolvedValue(
    [1, 2].map((dayNumber) => ({
      studentId: 'stu-2',
      dayNumber,
      completed: true,
      durationSeconds: 0,
    }))
  );
  db.certificate.findMany.mockResolvedValue([]);
  db.studentProfile.findMany.mockResolvedValue([{ userId: 'stu-1', name: 'One' }, { userId: 'stu-2', name: 'Two' }]);
  db.cohortMember.findMany.mockResolvedValue([]);
  db.courseSession.findMany.mockResolvedValue([]);
  db.assessment.findMany.mockResolvedValue([]);
  db.assessmentSubmission.findMany.mockResolvedValue([]);
});

describe('getRoster', () => {
  it('gives the assigned trainer each student with completion and eligibility', async () => {
    const roster = await getRoster('course-1', 'trainer-1');
    expect(roster).toEqual([
      expect.objectContaining({
        email: 'one@example.com',
        completion: expect.objectContaining({ modulesCompleted: 0, modulesTotal: 2 }),
        eligibility: expect.objectContaining({ status: 'not_eligible' }),
        certificate: null,
      }),
      expect.objectContaining({
        email: 'two@example.com',
        completion: expect.objectContaining({ isComplete: true }),
        eligibility: expect.objectContaining({ status: 'eligible' }),
      }),
    ]);
  });

  it('is open to the course admin who owns the course', async () => {
    db.courseAdminProfile.findUnique.mockResolvedValue({
      id: 'admin-profile-1',
      userId: 'admin-1',
    });
    await expect(getRoster('course-1', 'admin-1')).resolves.toHaveLength(2);
  });

  it('refuses other trainers and course admins who do not own the course', async () => {
    await expect(getRoster('course-1', 'trainer-2')).rejects.toMatchObject({ statusCode: 403 });
    db.courseAdminProfile.findUnique.mockResolvedValue({ id: 'other-profile', userId: 'admin-2' });
    await expect(getRoster('course-1', 'admin-2')).rejects.toMatchObject({ statusCode: 403 });
    expect(db.enrollment.findMany).not.toHaveBeenCalled();
  });

  it('serialises an issued certificate', async () => {
    db.certificate.findMany.mockResolvedValue([
      { id: 'cert-2', enrollmentId: 'enr-2', issuedAt: new Date('2026-12-01T00:00:00Z') },
    ]);
    const roster = await getRoster('course-1', 'trainer-1');
    expect(roster[1]).toMatchObject({
      eligibility: { status: 'issued' },
      certificate: { id: 'cert-2', issuedAt: '2026-12-01T00:00:00.000Z' },
    });
  });
});

describe('offline completion is recorded from attendance', () => {
  const SESSION = { id: 'sess-1', courseId: 'course-1', dayNumber: 1, status: 'scheduled' };

  beforeEach(() => {
    db.course.findUnique.mockResolvedValue({ ...COURSE, deliveryMode: 'offline' });
    db.courseSession.findUnique.mockResolvedValue(SESSION);
    db.courseSession.update.mockImplementation(async ({ data }) => ({ ...SESSION, ...data }));
    db.attendanceRecord.upsert.mockResolvedValue({});
  });

  it('after attendance is marked, the course is checked for newly completed students', async () => {
    await markAttendance('sess-1', 'trainer-1', {
      records: [{ studentId: 'stu-1', status: 'present' }],
    });
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function));
    expect(db.courseSession.update).toHaveBeenCalledWith({
      where: { id: 'sess-1' },
      data: { status: 'completed', cancelReason: null },
    });
    expect(completion.tryRecordCourseCompletions).toHaveBeenCalledWith('course-1');
  });

  it('cancelling the last scheduled session also re-checks (it can finish the schedule)', async () => {
    db.enrollment.findMany.mockResolvedValue([]);
    await updateSession('sess-1', 'trainer-1', {
      status: 'cancelled',
      cancelReason: 'Venue closed',
    });
    expect(completion.tryRecordCourseCompletions).toHaveBeenCalledWith('course-1');
  });
});
