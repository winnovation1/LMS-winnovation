import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findMany: vi.fn() },
  cohort: { findMany: vi.fn() },
  enrollment: { findMany: vi.fn() },
  course: { findMany: vi.fn() },
  cohortMember: { findMany: vi.fn() },
  assessment: { findMany: vi.fn() },
}));

vi.mock('../../config/prisma.js', () => ({ prisma: db }));
vi.mock('../users/displayName.js', () => ({
  loadNamedUsers: vi.fn(async (ids: string[]) =>
    new Map(ids.map((id) => [id, { id, name: `${id} name`, email: `${id}@example.test` }]))
  ),
}));

const {
  listCollegeAssignmentSummaries,
  listCollegeCourseAssignments,
} = await import('./collegeAssignments.service.js');

beforeEach(() => {
  vi.resetAllMocks();
});

describe('College Admin assignments', () => {
  function setAssignmentData() {
    db.user.findMany.mockResolvedValue([{ id: 'student-1' }, { id: 'student-2' }]);
    db.cohort.findMany.mockResolvedValue([
      { id: 'batch-a', name: 'Batch A', courseId: 'course-1' },
      { id: 'batch-other-course', name: 'Other course batch', courseId: 'course-2' },
    ]);
    db.enrollment.findMany.mockResolvedValue([
      { studentId: 'student-1', courseId: 'course-1' },
      { studentId: 'student-2', courseId: 'course-1' },
    ]);
    db.course.findMany.mockResolvedValue([
      { id: 'course-1', title: 'Course 1', trainerId: 'trainer-1' },
    ]);
    db.cohortMember.findMany.mockResolvedValue([
      { studentId: 'student-1', cohortId: 'batch-a' },
      { studentId: 'outside-student', cohortId: 'batch-a' },
    ]);
    db.assessment.findMany.mockResolvedValue([
      {
        id: 'course-assignment',
        courseId: 'course-1',
        cohortId: null,
        title: 'Course assignment',
        instructions: 'Submit your work',
        attachmentUrl: null,
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
        dueDate: new Date('2026-10-10T00:00:00.000Z'),
        maxScore: 20,
        createdById: 'trainer-1',
        submissions: [
          {
            id: 'submission-1',
            studentId: 'student-1',
            status: 'submitted',
            score: null,
            feedback: null,
            responseUrl: 'https://example.test/submission',
            notes: 'Student notes',
            submittedAt: new Date('2026-10-05T00:00:00.000Z'),
            gradedAt: null,
          },
          {
            id: 'outside-submission',
            studentId: 'outside-student',
            status: 'graded',
            score: 20,
            feedback: null,
            responseUrl: null,
            notes: null,
            submittedAt: new Date('2026-10-05T00:00:00.000Z'),
            gradedAt: new Date('2026-10-06T00:00:00.000Z'),
          },
        ],
      },
      {
        id: 'batch-assignment',
        courseId: 'course-1',
        cohortId: 'batch-a',
        title: 'Batch assignment',
        instructions: null,
        attachmentUrl: null,
        createdAt: new Date('2026-10-02T00:00:00.000Z'),
        dueDate: null,
        maxScore: 10,
        createdById: null,
        submissions: [
          {
            id: 'graded-submission',
            studentId: 'student-1',
            status: 'graded',
            score: 9,
            feedback: 'Good work',
            responseUrl: null,
            notes: null,
            submittedAt: new Date('2026-10-05T00:00:00.000Z'),
            gradedAt: new Date('2026-10-06T00:00:00.000Z'),
          },
        ],
      },
      {
        id: 'wrong-batch-assignment',
        courseId: 'course-1',
        cohortId: 'batch-other-course',
        title: 'Wrong course batch assignment',
        createdAt: new Date('2026-10-03T00:00:00.000Z'),
        dueDate: null,
        maxScore: 10,
        submissions: [],
      },
    ]);
  }

  it('counts eligible assignments and ignores submissions from students outside the college', async () => {
    setAssignmentData();

    await expect(listCollegeAssignmentSummaries('college-a')).resolves.toEqual([
      {
        courseId: 'course-1',
        assignmentCount: 2,
        submittedCount: 2,
        pendingCount: 1,
      },
    ]);
    expect(db.user.findMany).toHaveBeenCalledWith({
      where: { collegeId: 'college-a', role: 'student' },
      select: { id: true },
    });
    expect(db.cohort.findMany).toHaveBeenCalledWith({
      where: { collegeId: 'college-a' },
      select: { id: true, name: true, courseId: true },
    });
  });

  it('lists course and batch assignment submissions only for eligible college students', async () => {
    setAssignmentData();

    const assignments = await listCollegeCourseAssignments('college-a', 'course-1');

    expect(assignments).toMatchObject([
      {
        id: 'course-assignment',
        assignedCount: 2,
        submittedCount: 1,
        pendingCount: 1,
        pendingEvaluationCount: 1,
        trainerName: 'trainer-1 name',
        students: [
          {
            studentId: 'student-1',
            submission: { id: 'submission-1', status: 'submitted', notes: 'Student notes' },
          },
          { studentId: 'student-2', submission: null },
        ],
      },
      {
        id: 'batch-assignment',
        cohortName: 'Batch A',
        assignedCount: 1,
        submittedCount: 1,
        gradedCount: 1,
        pendingEvaluationCount: 0,
        students: [
          {
            studentId: 'student-1',
            submission: { id: 'graded-submission', status: 'graded', score: 9 },
          },
        ],
      },
    ]);
    expect(assignments.some((assignment) => assignment.id === 'wrong-batch-assignment')).toBe(false);
    expect(assignments.flatMap((assignment) => assignment.students).map((student) => student.studentId))
      .not.toContain('outside-student');
    expect(db.assessment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          courseId: { in: ['course-1'] },
          type: 'assignment',
          OR: [{ cohortId: null }, { cohortId: { in: ['batch-a', 'batch-other-course'] } }],
        },
      })
    );
  });

  it('does not reveal courses outside the college scope', async () => {
    setAssignmentData();

    await expect(
      listCollegeCourseAssignments('college-a', 'foreign-course')
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(db.assessment.findMany).not.toHaveBeenCalled();
  });
});
