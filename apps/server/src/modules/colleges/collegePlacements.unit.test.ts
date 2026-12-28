import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  studentProfile: { findMany: vi.fn() },
  placement: { groupBy: vi.fn() },
  enrollment: { findMany: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
  cohortMember: { findMany: vi.fn() },
}));

vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const { getCollegeAttendanceReport, getCollegePlacements } = await import('./college.service.js');

beforeEach(() => {
  vi.resetAllMocks();
});

describe('getCollegePlacements', () => {
  it('counts completed placements by the college students’ domain', async () => {
    db.studentProfile.findMany.mockResolvedValue([
      { userId: 'student-1', domain: 'AI' },
      { userId: 'student-2', domain: 'AI' },
      { userId: 'student-3', domain: null },
    ]);
    db.placement.groupBy.mockResolvedValue([
      { studentId: 'student-1', _count: { _all: 2 } },
      { studentId: 'student-2', _count: { _all: 1 } },
      { studentId: 'student-3', _count: { _all: 1 } },
    ]);

    await expect(getCollegePlacements('college-1')).resolves.toEqual([
      { domain: 'AI', placements: 3 },
      { domain: 'Unspecified', placements: 1 },
    ]);
    expect(db.studentProfile.findMany).toHaveBeenCalledWith({
      where: { collegeId: 'college-1' },
      select: { userId: true, domain: true },
    });

    expect(db.placement.groupBy).toHaveBeenCalledWith({
      by: ['studentId'],
      where: {
        studentId: { in: ['student-1', 'student-2', 'student-3'] },
        status: 'placed',
      },
      _count: { _all: true },
    });
  });

  describe('getCollegeAttendanceReport', () => {
    it('aggregates stored attendance marks from completed sessions and applies the batch filter', async () => {
      db.cohortMember.findMany.mockResolvedValue([{ studentId: 'student-1' }]);
      db.enrollment.findMany.mockResolvedValue([
        {
          courseId: 'course-1',
          studentId: 'student-1',
          course: { title: 'Offline course', deliveryMode: 'offline' },
        },
      ]);
      db.attendanceRecord.findMany.mockResolvedValue([
        { studentId: 'student-1', status: 'present', session: { courseId: 'course-1', status: 'completed' } },
        { studentId: 'student-1', status: 'absent', session: { courseId: 'course-1', status: 'completed' } },
        { studentId: 'student-1', status: 'excused', session: { courseId: 'course-1', status: 'completed' } },
      ]);

      const report = await getCollegeAttendanceReport('college-1', {
        courseId: 'course-1',
        batchId: 'batch-1',
      });

      expect(report).toMatchObject([
        {
          courseId: 'course-1',
          studentsEnrolled: 1,
          present: 1,
          absent: 1,
          excused: 1,
          totalRecords: 3,
        },
      ]);
      expect(db.cohortMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            cohortId: 'batch-1',
            cohort: { collegeId: 'college-1' },
            student: { collegeId: 'college-1', role: 'student' },
          },
        })
      );
      expect(db.attendanceRecord.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            session: expect.objectContaining({ status: 'completed' }),
          }),
        })
      );
    });
  });

  it('returns no placements without querying the placement table when the college has no students', async () => {
    db.studentProfile.findMany.mockResolvedValue([]);

    await expect(getCollegePlacements('empty-college')).resolves.toEqual([]);
    expect(db.placement.groupBy).not.toHaveBeenCalled();
  });
});
