import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findMany: vi.fn() },
  cohortMember: { findMany: vi.fn() },
  enrollment: { findMany: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
}));

vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const { getCollegeAttendanceReport } = await import('./college.service.js');

beforeEach(() => {
  vi.clearAllMocks();
  db.user.findMany.mockResolvedValue([
    { id: 'student-1' },
    { id: 'student-2' },
    { id: 'student-3' },
  ]);
  db.cohortMember.findMany.mockResolvedValue([]);
  db.enrollment.findMany.mockResolvedValue([
    {
      studentId: 'student-1',
      courseId: 'course-1',
      course: { title: 'Course One', deliveryMode: 'offline' },
    },
    {
      studentId: 'student-2',
      courseId: 'course-1',
      course: { title: 'Course One', deliveryMode: 'offline' },
    },
  ]);
  db.attendanceRecord.findMany.mockResolvedValue([
    {
      studentId: 'student-1',
      status: 'present',
      session: { courseId: 'course-1', status: 'completed' },
    },
    {
      studentId: 'student-2',
      status: 'absent',
      session: { courseId: 'course-1', status: 'completed' },
    },
    {
      studentId: 'student-3',
      status: 'present',
      session: { courseId: 'course-1', status: 'completed' },
    },
    {
      studentId: 'student-1',
      status: 'absent',
      session: { courseId: 'course-1', status: 'cancelled' },
    },
  ]);
});

describe('College Admin course attendance report', () => {
  it('counts only completed-session records for students enrolled in that course', async () => {
    const [report] = await getCollegeAttendanceReport('college-1');

    expect(db.attendanceRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          session: expect.objectContaining({
            status: 'completed',
          }),
        }),
      })
    );
    expect(report).toMatchObject({
      courseId: 'course-1',
      studentsEnrolled: 2,
      present: 1,
      absent: 1,
      excused: 0,
      totalRecords: 2,
      attendancePercentage: 50,
    });
  });

  it('scopes a batch report to that batch within the requested college', async () => {
    db.cohortMember.findMany.mockResolvedValue([{ studentId: 'student-1' }]);
    db.enrollment.findMany.mockResolvedValue([
      {
        studentId: 'student-1',
        courseId: 'course-1',
        course: { title: 'Course One', deliveryMode: 'offline' },
      },
    ]);

    await getCollegeAttendanceReport('college-1', { batchId: 'batch-1' });

    expect(db.cohortMember.findMany).toHaveBeenCalledWith({
      where: {
        cohortId: 'batch-1',
        cohort: { collegeId: 'college-1' },
        student: { collegeId: 'college-1', role: 'student' },
      },
      select: { studentId: true },
    });
    expect(db.enrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ studentId: { in: ['student-1'] } }),
      })
    );
    expect(db.user.findMany).not.toHaveBeenCalled();
  });
});
