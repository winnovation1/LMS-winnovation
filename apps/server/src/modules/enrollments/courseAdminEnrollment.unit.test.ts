import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@forge-loom/shared-types';

const db = vi.hoisted(() => ({
  courseAdminProfile: { findUnique: vi.fn() },
  course: { findFirst: vi.fn() },
  cohort: { findFirst: vi.fn() },
  college: { findUnique: vi.fn() },
  $transaction: vi.fn(),
  user: { findMany: vi.fn() },
  enrollment: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  notification: { createMany: vi.fn(), create: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const batchService = vi.hoisted(() => ({ addMembers: vi.fn(), importMembers: vi.fn() }));
vi.mock('../cohorts/cohort.service.js', () => batchService);
const sessions = vi.hoisted(() => ({ ensureSessionsForCourse: vi.fn() }));
vi.mock('../sessions/session.service.js', () => sessions);
vi.mock('../../utils/password.js', () => ({ hashPassword: vi.fn(async () => 'hashed') }));

const { enrollCourseAdminStudents } = await import('./courseAdminEnrollment.service.js');
const { courseAdminEnrollmentSchema } = await import('./courseAdminEnrollment.validation.js');

const viewer = { userId: 'admin-1', role: Role.CourseAdmin };
const course = { id: 'course-1', title: 'Course', status: 'published', trainerId: 'trainer-1', deliveryMode: 'online' };

beforeEach(() => {
  vi.resetAllMocks();
  db.courseAdminProfile.findUnique.mockResolvedValue({ id: 'profile-1' });
  db.course.findFirst.mockResolvedValue(course);
  db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db));
  db.college.findUnique.mockResolvedValue({ id: 'college-1' });
  db.user.findMany.mockResolvedValue([{ id: 'student-1' }]);
  db.enrollment.findMany.mockResolvedValue([]);
  db.enrollment.create.mockResolvedValue({ id: 'enrollment-1' });
  batchService.addMembers.mockResolvedValue({ added: 1, alreadyMembers: 0, created: [], notFound: [], invalid: [] });
  batchService.importMembers.mockResolvedValue({ added: 1, alreadyMembers: 0, created: [], notFound: [], invalid: [] });
});

describe('course admin enrollment with optional batch', () => {
  it('accepts an omitted or null batchId in the request', () => {
    const base = { courseId: 'course-1', collegeId: 'college-1', studentIds: ['student-1'] };
    expect(courseAdminEnrollmentSchema.parse(base).batchId).toBeUndefined();
    expect(courseAdminEnrollmentSchema.parse({ ...base, batchId: null }).batchId).toBeNull();
  });

  it('keeps batch enrollment on the existing membership path', async () => {
    db.cohort.findFirst.mockResolvedValue({ id: 'batch-1', collegeId: 'college-1' });
    const result = await enrollCourseAdminStudents({ courseId: 'course-1', collegeId: 'college-1', batchId: 'batch-1', studentIds: ['student-1'], createMissing: false }, viewer);
    expect(result.added).toBe(1);
    expect(batchService.addMembers).toHaveBeenCalledWith('batch-1', { studentIds: ['student-1'] }, viewer);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a batch from another course', async () => {
    db.cohort.findFirst.mockResolvedValue(null);
    await expect(enrollCourseAdminStudents({ courseId: 'course-1', batchId: 'other-batch', studentIds: ['student-1'], createMissing: false }, viewer)).rejects.toMatchObject({ statusCode: 400 });
    expect(batchService.addMembers).not.toHaveBeenCalled();
  });

  it.each([undefined, null])('creates a course-level enrollment when batchId is %s', async (batchId) => {
    const result = await enrollCourseAdminStudents({ courseId: 'course-1', collegeId: 'college-1', batchId, studentIds: ['student-1'], createMissing: false }, viewer);
    expect(result.added).toBe(1);
    expect(db.enrollment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ studentId: 'student-1', courseId: 'course-1', status: 'active', paymentAmount: 0 }) });
    expect(batchService.addMembers).not.toHaveBeenCalled();
  });

  it('keeps duplicate enrollment prevention for course-level enrollment', async () => {
    db.enrollment.findMany.mockResolvedValue([{ id: 'existing', studentId: 'student-1', status: 'active' }]);
    const result = await enrollCourseAdminStudents({ courseId: 'course-1', collegeId: 'college-1', studentIds: ['student-1'], createMissing: false }, viewer);
    expect(result).toMatchObject({ added: 0, alreadyMembers: 1 });
    expect(db.enrollment.create).not.toHaveBeenCalled();
  });

  it('rejects a Course Admin who does not own the course', async () => {
    db.course.findFirst.mockResolvedValue(null);
    await expect(enrollCourseAdminStudents({ courseId: 'course-1', collegeId: 'college-1', studentIds: ['student-1'], createMissing: false }, viewer)).rejects.toMatchObject({ statusCode: 404 });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
