import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findMany: vi.fn(), count: vi.fn() },
  enrollment: { findMany: vi.fn() },
  cohort: { findMany: vi.fn(), count: vi.fn() },
  cohortMember: { findMany: vi.fn() },
  course: { findMany: vi.fn() },
  courseSession: { findMany: vi.fn(), groupBy: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
  assessment: { findMany: vi.fn() },
  trainerEnrollmentRequest: { count: vi.fn() },
  certificate: { count: vi.fn() },
}));

vi.mock('../../config/prisma.js', () => ({ prisma: db }));
vi.mock('../users/displayName.js', () => ({
  loadNamedUsers: vi.fn(async () => new Map([
    ['college-student', { name: 'College Student', email: 'student@college.test' }],
  ])),
  nameFromEmail: vi.fn((email: string) => email),
}));
vi.mock('../progress/courseCompletion.js', () => ({
  loadCompletions: vi.fn(async () => new Map()),
}));

const {
  getDashboardSummary,
  listCollegeClassActivity,
  listStudentAttendance,
} = await import('./collegeInsights.service.js');

beforeEach(() => {
  vi.clearAllMocks();
  db.user.findMany.mockResolvedValue([{ id: 'college-student' }]);
  db.user.count.mockResolvedValue(0);
  db.enrollment.findMany.mockResolvedValue([{ studentId: 'college-student', courseId: 'course-1', status: 'active' }]);
  db.cohort.findMany.mockResolvedValue([{ id: 'college-batch', courseId: 'course-1' }]);
  db.cohort.count.mockResolvedValue(0);
  db.cohortMember.findMany.mockResolvedValue([{ cohortId: 'college-batch' }]);
  db.courseSession.findMany.mockResolvedValue([]);
  db.courseSession.groupBy.mockResolvedValue([]);
  db.attendanceRecord.findMany.mockResolvedValue([]);
  db.assessment.findMany.mockResolvedValue([]);
  db.trainerEnrollmentRequest.count.mockResolvedValue(0);
  db.certificate.count.mockResolvedValue(0);
  db.course.findMany.mockResolvedValue([
    {
      id: 'course-1',
      title: 'College Course',
      sessions: [
        {
          id: 'class-1',
          courseId: 'course-1',
          dayNumber: 1,
          scheduledDate: new Date('2026-12-01T10:00:00Z'),
          endsAt: new Date('2026-12-01T11:00:00Z'),
          title: 'Day one',
          description: null,
          meetingLink: null,
          mode: 'offline',
          status: 'completed',
          cancelReason: null,
          trainerId: 'trainer-1',
          createdAt: new Date('2026-12-01T09:00:00Z'),
          updatedAt: new Date('2026-12-01T11:00:00Z'),
          attendanceRecords: [
            {
              studentId: 'college-student',
              status: 'present',
              markedAt: new Date('2026-12-01T11:05:00Z'),
            },
          ],
          assessments: [],
        },
      ],
    },
  ]);
});

describe('College Admin class activity scoping', () => {
  it('pins class attendance queries to the authenticated college students and cohorts', async () => {
    const result = await listCollegeClassActivity('college-1', {});

    expect(db.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { collegeId: 'college-1', role: 'student' } })
    );
    expect(db.course.findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { id: { in: ['course-1'] } },
      select: {
        sessions: {
          include: {
            attendanceRecords: { where: { studentId: { in: ['college-student'] } } },
          },
        },
      },
    });
    expect(result[0]?.sessions[0]?.attendance.records[0]).toMatchObject({
      studentId: 'college-student',
      studentName: 'College Student',
      status: 'present',
    });
  });

  it('does not report attendance attached to a cancelled session', async () => {
    db.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        title: 'College Course',
        sessions: [
          {
            id: 'class-cancelled',
            courseId: 'course-1',
            dayNumber: 2,
            scheduledDate: new Date('2026-12-02T10:00:00Z'),
            endsAt: new Date('2026-12-02T11:00:00Z'),
            title: 'Cancelled class',
            description: null,
            meetingLink: null,
            mode: 'offline',
            status: 'cancelled',
            cancelReason: 'Venue unavailable',
            trainerId: 'trainer-1',
            createdAt: new Date('2026-12-02T09:00:00Z'),
            updatedAt: new Date('2026-12-02T09:30:00Z'),
            attendanceRecords: [
              {
                studentId: 'college-student',
                status: 'present',
                markedAt: new Date('2026-12-02T09:15:00Z'),
              },
            ],
            assessments: [],
          },
        ],
      },
    ]);

    const result = await listCollegeClassActivity('college-1', {});

    expect(result[0]?.sessions[0]?.attendance).toMatchObject({
      present: 0,
      absent: 0,
      excused: 0,
      records: [],
    });
  });

  it('uses only completed-session records for enrolled course students', async () => {
    db.course.findMany.mockResolvedValue([
      { id: 'course-1', title: 'College Course' },
    ]);
    db.courseSession.groupBy.mockResolvedValue([
      { courseId: 'course-1', _count: { _all: 2 } },
    ]);
    db.attendanceRecord.findMany.mockResolvedValue([
      {
        studentId: 'college-student',
        status: 'present',
        session: { courseId: 'course-1', status: 'completed' },
      },
      {
        studentId: 'not-enrolled',
        status: 'absent',
        session: { courseId: 'course-1', status: 'completed' },
      },
      {
        studentId: 'college-student',
        status: 'absent',
        session: { courseId: 'course-1', status: 'cancelled' },
      },
    ]);

    const [row] = await listStudentAttendance('college-1', {});

    expect(db.attendanceRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          session: expect.objectContaining({ status: 'completed' }),
        }),
      })
    );
    expect(row).toMatchObject({
      studentId: 'college-student',
      present: 1,
      absent: 0,
      excused: 0,
      sessionsHeld: 2,
      attendancePercent: 100,
    });
  });

  it('limits the dashboard attendance summary to enrolled students in completed offline classes', async () => {
    db.cohort.findMany.mockResolvedValue([]);
    db.course.findMany.mockResolvedValue([
      { id: 'course-1', title: 'College Course', syllabus: [] },
    ]);
    db.courseSession.findMany.mockResolvedValue([
      { id: 'completed-offline', courseId: 'course-1', status: 'completed' },
      { id: 'cancelled-offline', courseId: 'course-1', status: 'cancelled' },
      { id: 'completed-online', courseId: 'course-2', status: 'completed' },
    ]);
    db.attendanceRecord.findMany.mockResolvedValue([
      { studentId: 'college-student', sessionId: 'completed-offline', status: 'present' },
      { studentId: 'not-enrolled', sessionId: 'completed-offline', status: 'absent' },
      { studentId: 'college-student', sessionId: 'cancelled-offline', status: 'absent' },
      { studentId: 'college-student', sessionId: 'completed-online', status: 'absent' },
    ]);

    const summary = await getDashboardSummary('college-1');

    expect(db.attendanceRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          sessionId: { in: ['completed-offline'] },
        }),
      })
    );
    expect(summary.attendancePercent).toBe(100);
  });
});
