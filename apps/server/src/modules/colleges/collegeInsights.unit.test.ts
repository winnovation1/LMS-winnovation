import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findMany: vi.fn() },
  enrollment: { findMany: vi.fn() },
  cohortMember: { findMany: vi.fn() },
  cohort: { findFirst: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
  college: { findUnique: vi.fn() },
  course: { findMany: vi.fn(), findFirst: vi.fn() },
  courseSession: { groupBy: vi.fn(), findMany: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
  assessment: { findMany: vi.fn() },
  assessmentSubmission: { findMany: vi.fn() },
  certificate: { findMany: vi.fn() },
}));

vi.mock('../../config/prisma.js', () => ({ prisma: db }));
vi.mock('../progress/courseCompletion.js', () => ({ loadCompletions: vi.fn() }));
vi.mock('../users/displayName.js', () => ({
  nameFromEmail: (email: string) => email,
  loadNamedUsers: vi.fn(async (ids: string[]) =>
    new Map(ids.map((id) => [id, { id, name: `${id} name`, email: `${id}@example.test` }]))
  ),
}));

const {
  getCollegeCourseAttendanceDetails,
  listCollegeClassActivity,
  listCollegeCourses,
  listCollegeFacultyDetails,
  listProgress,
  listStudentAttendance,
} =
  await import('./collegeInsights.service.js');
const { loadCompletions } = await import('../progress/courseCompletion.js');

beforeEach(() => {
  vi.resetAllMocks();
});

describe('College Admin read-only insights', () => {
  it('scopes faculty details to the authenticated college', async () => {
    db.user.findMany
      .mockResolvedValueOnce([
        {
          id: 'trainer-1',
          email: 'trainer@example.test',
          role: 'trainer',
          status: 'active',
          lastLoginAt: null,
          mentorProfile: null,
          coursesAsTrainer: [{ id: 'course-1', title: 'Course 1' }],
          cohortsAsTrainer: [{ id: 'batch-1', name: 'Batch 1', courseId: 'course-1' }],
          cohortsAsMentor: [],
          _count: { teamsAsTrainer: 2, teamsAsMentor: 0 },
        },
      ])
      .mockResolvedValueOnce([{ id: 'student-1' }]);
    db.enrollment.findMany.mockResolvedValue([{ studentId: 'student-1' }]);
    db.cohortMember.findMany.mockResolvedValue([]);

    await expect(listCollegeFacultyDetails('college-a')).resolves.toMatchObject([
      { userId: 'trainer-1', studentCount: 1, teams: 2 },
    ]);
    expect(db.user.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { collegeId: 'college-a', role: { in: ['trainer', 'mentor'] } } })
    );
  });

  it('lists courses assigned to the college batch even before students enroll', async () => {
    db.user.findMany.mockResolvedValue([]);
    db.cohort.findMany.mockResolvedValue([{ courseId: 'course-1' }]);
    db.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        title: 'Course 1',
        description: 'Course description',
        durationHours: 16,
        durationDays: 4,
        deliveryMode: 'offline',
        status: 'published',
        trainerId: null,
        syllabus: [],
      },
    ]);
    vi.mocked(loadCompletions).mockResolvedValue(new Map());
    db.cohort.groupBy.mockResolvedValue([{ courseId: 'course-1', _count: { _all: 1 } }]);
    db.courseSession.groupBy.mockResolvedValue([{ courseId: 'course-1', _count: { _all: 2 } }]);

    await expect(listCollegeCourses('college-a')).resolves.toMatchObject([
      {
        courseId: 'course-1',
        description: 'Course description',
        durationHours: 16,
        durationDays: 4,
        studentsEnrolled: 0,
        totalClassesHeld: 2,
        batches: 1,
      },
    ]);
  });

  it('counts only persisted attendance from completed offline sessions for enrolled college students', async () => {
    db.user.findMany.mockResolvedValue([{ id: 'student-1' }, { id: 'student-2' }]);
    db.enrollment.findMany.mockResolvedValue([
      { studentId: 'student-1', courseId: 'course-1', status: 'active' },
      { studentId: 'student-2', courseId: 'course-1', status: 'active' },
    ]);
    db.course.findMany.mockResolvedValue([{ id: 'course-1', title: 'Offline', deliveryMode: 'offline' }]);
    db.courseSession.groupBy.mockResolvedValue([{ courseId: 'course-1', _count: { _all: 4 } }]);
    db.attendanceRecord.findMany.mockResolvedValue([
      { studentId: 'student-1', status: 'present', session: { courseId: 'course-1', status: 'completed' } },
      { studentId: 'student-1', status: 'absent', session: { courseId: 'course-1', status: 'completed' } },
      { studentId: 'student-1', status: 'excused', session: { courseId: 'course-1', status: 'completed' } },
    ]);

    const rows = await listStudentAttendance('college-a', { courseId: 'course-1' });
    expect(rows).toMatchObject([
      { studentId: 'student-1', present: 1, absent: 1, excused: 1, sessionsHeld: 4, attendancePercent: 50 },
      { studentId: 'student-2', present: 0, absent: 0, excused: 0, sessionsHeld: 4, attendancePercent: null },
    ]);
    expect(db.user.findMany).toHaveBeenCalledWith({
      where: { collegeId: 'college-a', role: 'student' },
      select: { id: true },
    });
    expect(db.courseSession.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courseId: { in: ['course-1'] }, status: 'completed' } })
    );
    expect(db.attendanceRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          studentId: { in: ['student-1', 'student-2'] },
          session: { courseId: { in: ['course-1'] }, status: 'completed' },
        },
      })
    );
  });

  it('does not fabricate attendance for online-only courses and scopes batch membership to its college', async () => {
    db.cohortMember.findMany.mockResolvedValue([{ studentId: 'student-1' }]);
    db.enrollment.findMany.mockResolvedValue([{ studentId: 'student-1', courseId: 'online-course', status: 'active' }]);
    db.course.findMany.mockResolvedValue([]);

    await expect(listStudentAttendance('college-a', { batchId: 'batch-a' })).resolves.toEqual([]);
    expect(db.cohortMember.findMany).toHaveBeenCalledWith({
      where: {
        cohortId: 'batch-a',
        cohort: { collegeId: 'college-a' },
        student: { collegeId: 'college-a', role: 'student' },
      },
      select: { studentId: true },
    });
    expect(db.course.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['online-course'] }, deliveryMode: 'offline' } })
    );
    expect(db.attendanceRecord.findMany).not.toHaveBeenCalled();
  });

  it('keeps class activity and submissions within the selected college course and batch', async () => {
    db.cohortMember.findMany.mockResolvedValue([{ studentId: 'student-1', cohortId: 'batch-a' }]);
    db.enrollment.findMany.mockResolvedValue([
      { studentId: 'student-1', courseId: 'course-1', status: 'active' },
    ]);
    db.cohort.findMany.mockResolvedValue([{ id: 'batch-a', courseId: 'course-1' }]);
    db.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        title: 'Course 1',
        sessions: [
          {
            id: 'session-1',
            courseId: 'course-1',
            status: 'completed',
            mode: 'offline',
            dayNumber: 1,
            title: 'Day one',
            scheduledDate: new Date('2026-12-01T10:00:00.000Z'),
            endsAt: null,
            attendanceRecords: [
              {
                studentId: 'student-1',
                status: 'present',
                markedAt: new Date('2026-12-01T10:30:00.000Z'),
              },
            ],
            assessments: [
              {
                id: 'assignment-1',
                title: 'Assignment',
                maxScore: 10,
                attachmentUrl: null,
                dueDate: null,
                instructions: null,
                submissions: [
                  {
                    id: 'submission-1',
                    studentId: 'student-1',
                    status: 'graded',
                    score: 9,
                    submittedAt: new Date('2026-12-01T11:00:00.000Z'),
                    gradedAt: null,
                    responseUrl: null,
                    notes: null,
                    feedback: 'Good',
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);

    const result = await listCollegeClassActivity('college-a', {
      courseId: 'course-1',
      batchId: 'batch-a',
    });
    expect(result[0]?.sessions[0]?.attendance.records.map((record) => record.studentId)).toEqual([
      'student-1',
    ]);
    expect(result[0]?.sessions[0]?.classWorks[0]?.submissions.map((submission) => submission.id)).toEqual([
      'submission-1',
    ]);
    expect(db.cohortMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          cohortId: 'batch-a',
          cohort: { collegeId: 'college-a' },
          student: { collegeId: 'college-a', role: 'student' },
        },
      })
    );
    // Rows of other students, and batch-only classes of other colleges, are never loaded.
    const ownStudents = { studentId: { in: ['student-1'] } };
    expect(db.course.findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { id: { in: ['course-1'] } },
      select: {
        sessions: {
          where: { OR: [{ cohortId: null }, { cohort: { collegeId: 'college-a' } }] },
          include: {
            attendanceRecords: { where: ownStudents },
            assessments: { select: { submissions: { where: ownStudents } } },
          },
        },
      },
    });
  });

  it('builds a day-wise matrix from completed sessions and labels missing marks Not Marked', async () => {
    db.cohortMember.findMany.mockResolvedValue([{ studentId: 'student-1' }, { studentId: 'student-2' }]);
    db.cohort.findFirst.mockResolvedValue({ id: 'batch-a' });
    db.enrollment.findMany.mockResolvedValue([
      {
        studentId: 'student-1',
        enrolledAt: new Date('2026-09-01T00:00:00.000Z'),
        student: { email: 'one@example.test', studentProfile: { name: 'Student One' } },
      },
      {
        studentId: 'student-2',
        enrolledAt: new Date('2026-09-02T00:00:00.000Z'),
        student: { email: 'two@example.test', studentProfile: { name: 'Student Two' } },
      },
    ]);
    db.course.findFirst.mockResolvedValue({
      id: 'course-1',
      title: 'Course 1',
      description: 'Course description',
      durationHours: 20,
      durationDays: 4,
      deliveryMode: 'offline',
      status: 'published',
    });
    db.college.findUnique.mockResolvedValue({ name: 'College A' });
    db.courseSession.findMany.mockResolvedValue([
      {
        id: 'held-1',
        dayNumber: 1,
        title: 'Introduction',
        scheduledDate: new Date('2026-09-03T10:00:00.000Z'),
      },
      {
        id: 'held-2',
        dayNumber: 2,
        title: null,
        scheduledDate: new Date('2026-09-04T10:00:00.000Z'),
      },
    ]);
    db.attendanceRecord.findMany.mockResolvedValue([
      { sessionId: 'held-1', studentId: 'student-1', status: 'present' },
      { sessionId: 'held-1', studentId: 'student-2', status: 'excused' },
      { sessionId: 'held-2', studentId: 'student-2', status: 'absent' },
    ]);

    const report = await getCollegeCourseAttendanceDetails('college-a', 'course-1', 'batch-a');

    expect(report).toMatchObject({
      collegeName: 'College A',
      studentsEnrolled: 2,
      present: 1,
      absent: 1,
      excused: 1,
      notMarked: 1,
      attendancePercent: 50,
      students: [
        {
          studentId: 'student-1',
          attendanceBySession: { 'held-1': 'present', 'held-2': 'not_marked' },
          notMarked: 1,
          attendancePercent: 100,
        },
        {
          studentId: 'student-2',
          attendanceBySession: { 'held-1': 'excused', 'held-2': 'absent' },
          attendancePercent: 0,
        },
      ],
    });
    expect(db.cohortMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          cohortId: 'batch-a',
          cohort: { collegeId: 'college-a' },
          student: { collegeId: 'college-a', role: 'student' },
        },
      })
    );
    expect(db.courseSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { courseId: 'course-1', status: 'completed' },
      })
    );
    expect(db.attendanceRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          sessionId: { in: ['held-1', 'held-2'] },
          studentId: { in: ['student-1', 'student-2'] },
        },
      })
    );
  });

  it('returns enrolled students but no fabricated sessions when none have been held', async () => {
    db.user.findMany.mockResolvedValue([{ id: 'student-1' }]);
    db.enrollment.findMany.mockResolvedValue([
      {
        studentId: 'student-1',
        enrolledAt: new Date('2026-09-01T00:00:00.000Z'),
        student: { email: 'one@example.test', studentProfile: { name: 'Student One' } },
      },
    ]);
    db.course.findFirst.mockResolvedValue({
      id: 'course-1',
      title: 'Course 1',
      description: null,
      durationHours: 20,
      durationDays: 4,
      deliveryMode: 'offline',
      status: 'published',
    });
    db.college.findUnique.mockResolvedValue({ name: 'College A' });
    db.courseSession.findMany.mockResolvedValue([]);

    const report = await getCollegeCourseAttendanceDetails('college-a', 'course-1');

    expect(report).toMatchObject({
      studentsEnrolled: 1,
      sessions: [],
      present: 0,
      absent: 0,
      excused: 0,
      notMarked: 0,
      attendancePercent: null,
      students: [{ studentId: 'student-1', attendanceBySession: {}, attendancePercent: null }],
    });
    expect(db.attendanceRecord.findMany).not.toHaveBeenCalled();
  });

  it('reports persisted attendance, assignments, assessment scores and assigned faculty in progress rows', async () => {
    db.user.findMany.mockResolvedValue([{ id: 'student-1' }]);
    db.enrollment.findMany.mockResolvedValue([
      {
        studentId: 'student-1',
        courseId: 'course-1',
        status: 'active',
        enrolledAt: new Date('2026-09-01T00:00:00.000Z'),
      },
    ]);
    db.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        title: 'Course 1',
        deliveryMode: 'offline',
        trainerId: 'trainer-1',
        syllabus: [{ dayNumber: 1 }],
      },
    ]);
    vi.mocked(loadCompletions).mockResolvedValue(
      new Map([
        [
          'student-1',
          {
            modulesCompleted: 1,
            modulesTotal: 2,
            percent: 50,
            isComplete: false,
          },
        ],
      ])
    );
    db.cohortMember.findMany.mockResolvedValue([
      {
        studentId: 'student-1',
        cohort: {
          id: 'batch-1',
          name: 'Batch 1',
          courseId: 'course-1',
          trainerId: 'batch-trainer',
          mentorId: 'mentor-1',
        },
      },
    ]);
    db.certificate.findMany.mockResolvedValue([]);
    db.assessment.findMany.mockResolvedValue([
      { id: 'assignment-1', courseId: 'course-1', cohortId: null, type: 'assignment', maxScore: 10 },
      { id: 'quiz-1', courseId: 'course-1', cohortId: 'batch-1', type: 'quiz', maxScore: 10 },
    ]);
    db.assessmentSubmission.findMany.mockResolvedValue([
      { assessmentId: 'assignment-1', studentId: 'student-1', status: 'submitted', score: null },
      { assessmentId: 'quiz-1', studentId: 'student-1', status: 'graded', score: 8 },
    ]);
    db.attendanceRecord.findMany.mockResolvedValue([
      { studentId: 'student-1', status: 'present', session: { courseId: 'course-1', status: 'completed' } },
      { studentId: 'student-1', status: 'absent', session: { courseId: 'course-1', status: 'completed' } },
      { studentId: 'student-1', status: 'excused', session: { courseId: 'course-1', status: 'completed' } },
    ]);

    await expect(listProgress('college-a', { courseId: 'course-1' })).resolves.toMatchObject([
      {
        studentId: 'student-1',
        enrolledAt: '2026-09-01T00:00:00.000Z',
        batchIds: ['batch-1'],
        attendancePresent: 1,
        attendanceAbsent: 1,
        attendanceExcused: 1,
        attendancePercent: 50,
        assignmentsSubmitted: 1,
        assignmentsPending: 0,
        assessmentsSubmitted: 1,
        assessmentsTotal: 1,
        averageAssessmentPercent: 80,
        trainerName: 'batch-trainer name',
        mentorName: 'mentor-1 name',
      },
    ]);
    expect(db.assessment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          courseId: { in: ['course-1'] },
          OR: [{ cohortId: null }, { cohort: { collegeId: 'college-a' } }],
        },
      })
    );
  });
});
