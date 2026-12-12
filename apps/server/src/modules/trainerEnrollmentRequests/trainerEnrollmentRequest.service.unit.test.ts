import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  $transaction: vi.fn(),
  user: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  course: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  enrollment: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  trainerEnrollmentRequest: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
  },
}));

vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const sessions = vi.hoisted(() => ({
  ensureSessionsForCourse: vi.fn(),
}));
vi.mock('../sessions/session.service.js', () => sessions);

const { bulkApproveRequests, confirmBulkEnrollmentRequests, previewBulkEnrollmentRequests } =
  await import('./trainerEnrollmentRequest.service.js');

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
  db.user.findUnique.mockResolvedValue({
    id: 'trainer-1',
    role: 'trainer',
    status: 'active',
    collegeId: 'college-1',
  });
  db.course.findUnique.mockResolvedValue({
    id: 'course-1',
    status: 'published',
    trainerId: 'trainer-1',
  });
  db.enrollment.findMany.mockResolvedValue([]);
  db.trainerEnrollmentRequest.findMany.mockResolvedValue([]);
});

describe('bulk enrollment requests', () => {
  it('previews a valid student as ready', async () => {
    db.user.findMany.mockResolvedValue([
      {
        id: 'student-1',
        email: 'student@example.com',
        role: 'student',
        status: 'active',
        collegeId: 'college-1',
      },
    ]);

    const result = await previewBulkEnrollmentRequests('trainer-1', 'course-1', [
      {
        rowNumber: 2,
        email: 'student@example.com',
        validEmail: true,
        duplicate: false,
      },
    ]);

    expect(result.summary).toEqual({ total: 1, ready: 1, skipped: 0 });
    expect(result.rows[0]).toMatchObject({
      status: 'ready',
      studentId: 'student-1',
    });
  });

  it('creates selected student requests and reports the result', async () => {
    db.user.findMany.mockResolvedValue([
      {
        id: 'student-1',
        role: 'student',
        status: 'active',
        collegeId: 'college-1',
      },
    ]);
    db.trainerEnrollmentRequest.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'request-created', studentId: 'student-1' }]);
    db.trainerEnrollmentRequest.createMany.mockResolvedValue({ count: 1 });

    const result = await confirmBulkEnrollmentRequests('trainer-1', 'course-1', ['student-1']);

    expect(db.trainerEnrollmentRequest.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          trainerId: 'trainer-1',
          studentId: 'student-1',
          courseId: 'course-1',
          collegeId: 'college-1',
        }),
      ],
      skipDuplicates: true,
    });
    expect(result.summary).toEqual({
      requested: 1,
      created: 1,
      reusedRejected: 0,
      skipped: 0,
    });
  });
});

describe('bulk approval', () => {
  it('approves a pending request and generates sessions once', async () => {
    db.trainerEnrollmentRequest.findFirst.mockResolvedValue({
      id: 'request-1',
      studentId: 'student-1',
      courseId: 'course-1',
      status: 'pending',
    });
    db.enrollment.findFirst.mockResolvedValue(null);
    db.enrollment.create.mockResolvedValue({
      id: 'enrollment-1',
      status: 'active',
    });
    db.trainerEnrollmentRequest.updateMany.mockResolvedValue({ count: 1 });
    db.trainerEnrollmentRequest.findUniqueOrThrow.mockResolvedValue({
      id: 'request-1',
      studentId: 'student-1',
      courseId: 'course-1',
      course: { id: 'course-1', title: 'Course' },
    });
    db.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        deliveryMode: 'offline',
        syllabus: [],
      },
    ]);

    const result = await bulkApproveRequests('college-1', 'college-admin-1', ['request-1']);

    expect(result.summary).toEqual({ requested: 1, approved: 1, skipped: 0 });
    expect(db.enrollment.create).toHaveBeenCalledWith({
      data: {
        studentId: 'student-1',
        courseId: 'course-1',
        status: 'active',
        paymentAmount: 0,
      },
    });
    expect(sessions.ensureSessionsForCourse).toHaveBeenCalledOnce();
  });
});
