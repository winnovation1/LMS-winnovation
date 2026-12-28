import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@forge-loom/shared-types';

const db = vi.hoisted(() => ({
  user: { findMany: vi.fn() },
  enrollment: { findMany: vi.fn() },
  cohortMember: { findMany: vi.fn() },
  courseSession: { findMany: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
  courseAdminProfile: { findUnique: vi.fn() },
  course: { findMany: vi.fn() },
}));

vi.mock('../../config/prisma.js', () => ({ prisma: db }));
vi.mock('../courses/courseAccess.js', () => ({
  requireCourse: vi.fn(async (id: string) => ({ id, title: 'Course' })),
}));
vi.mock('../classResources/classResource.routes.js', () => ({
  canManageCourseResources: vi.fn(async () => true),
}));

const { listCourseClassActivity, listStudentClassroom } = await import('./classActivity.service.js');
const { canManageCourseResources } = await import('../classResources/classResource.routes.js');
const session = {
  id: 'class-1',
  courseId: 'course-1',
  dayNumber: 1,
  scheduledDate: new Date('2026-12-01T10:00:00Z'),
  endsAt: new Date('2026-12-01T11:00:00Z'),
  title: 'Day one',
  description: null,
  meetingLink: 'https://meet.example/class',
  mode: 'live_online',
  status: 'completed',
  cancelReason: null,
  trainerId: 'trainer-1',
  createdAt: new Date('2026-12-01T09:00:00Z'),
  updatedAt: new Date('2026-12-01T11:00:00Z'),
};

beforeEach(() => {
  vi.clearAllMocks();
  db.user.findMany.mockResolvedValue([]);
  db.enrollment.findMany.mockResolvedValue([]);
  db.cohortMember.findMany.mockResolvedValue([
    { cohort: { name: 'Batch A', course: { id: 'course-1', title: 'Course One' } } },
  ]);
  db.courseSession.findMany.mockResolvedValue([session]);
  db.attendanceRecord.findMany.mockResolvedValue([
    {
      sessionId: 'class-1',
      status: 'present',
      markedAt: new Date('2026-12-01T11:05:00Z'),
    },
  ]);
});

describe('class activity access and reporting', () => {
  it('includes course assignments through a student batch assignment and personal attendance', async () => {
    const [course] = await listStudentClassroom('student-1');

    expect(course).toMatchObject({
      courseId: 'course-1',
      batchNames: ['Batch A'],
      attendance: { sessionsHeld: 1, present: 1, attendancePercent: 100 },
    });
    expect(course?.sessions[0]?.status).toBe('present');
  });

  it('returns class counts and written-work submission counts for an authorized course admin', async () => {
    db.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        title: 'Course One',
        sessions: [
          {
            ...session,
            attendanceRecords: [
              { studentId: 'student-1', status: 'present', markedAt: new Date('2026-12-01T11:01:00Z') },
              { studentId: 'student-2', status: 'absent', markedAt: new Date('2026-12-01T11:01:00Z') },
            ],
            assessments: [
              {
                id: 'assessment-1',
                title: 'Question paper',
                dueDate: new Date('2026-12-05T00:00:00Z'),
                maxScore: 20,
                submissions: [{ status: 'submitted' }, { status: 'graded' }],
              },
            ],
          },
        ],
      },
    ]);

    const result = await listCourseClassActivity(
      { userId: 'course-admin-1', role: Role.CourseAdmin },
      'course-1'
    );

    expect(result).toMatchObject({
      scheduledClasses: 0,
      completedClasses: 1,
      classWorksPublished: 1,
      classWorkSubmissions: 2,
      classWorksToGrade: 1,
    });
    expect(result.courses[0]?.sessions[0]?.attendance).toEqual({
      present: 1,
      absent: 1,
      excused: 0,
      records: [
        {
          studentId: 'student-1',
          studentName: 'Student',
          studentEmail: '',
          status: 'present',
          markedAt: '2026-12-01T11:01:00.000Z',
        },
        {
          studentId: 'student-2',
          studentName: 'Student',
          studentEmail: '',
          status: 'absent',
          markedAt: '2026-12-01T11:01:00.000Z',
        },
      ],
    });
  });

  it('denies a caller who does not manage the requested course', async () => {
      vi.mocked(canManageCourseResources).mockResolvedValue(false);

      await expect(
        listCourseClassActivity(
          { userId: 'other-trainer', role: Role.Trainer },
          'course-1'
        )
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(db.course.findMany).not.toHaveBeenCalled();
  });
});
