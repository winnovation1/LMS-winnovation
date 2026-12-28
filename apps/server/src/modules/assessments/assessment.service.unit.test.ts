import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@forge-loom/shared-types';

const db = vi.hoisted(() => ({
  assessment: {
    create: vi.fn(),
    delete: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  assessmentSubmission: {
    create: vi.fn(),
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
  courseSession: {
    findUnique: vi.fn(),
  },
  enrollment: {
    count: vi.fn(),
    findMany: vi.fn(),
  },
  cohortMember: {
    count: vi.fn(),
    findMany: vi.fn(),
  },
  notification: {
    createMany: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock('../../config/prisma.js', () => ({ prisma: db }));
vi.mock('../../config/env.js', () => ({ env: { cloudinary: { cloudName: 'test-cloud' } } }));
vi.mock('../courses/courseAccess.js', () => ({
  ACCESS_GRANTING_ENROLLMENT_STATUSES: ['active', 'completed'],
  canViewCourse: vi.fn(),
  requireCourse: vi.fn(async (id: string) => ({ id, title: 'Course' })),
}));
vi.mock('../classResources/classResource.routes.js', () => ({
  canManageCourseResources: vi.fn(async () => true),
}));
vi.mock('../cohorts/cohort.service.js', () => ({
  cohortIdsForStudent: vi.fn(async () => []),
}));
vi.mock('../notifications/notification.service.js', () => ({
  createNotification: vi.fn(),
}));
vi.mock('../users/displayName.js', () => ({
  loadNamedUsers: vi.fn(async () => new Map([['student-1', { name: 'Student One', email: 'student@example.test' }]])),
}));

const { createClassQuiz, listMyAssessments, submit } = await import('./assessment.service.js');
const { createClassQuizSchema, submitSchema } = await import('./assessment.validation.js');

const VIEWER = { userId: 'trainer-1', role: Role.Trainer };
const ENDED_CLASS = {
  id: 'class-1',
  courseId: 'course-1',
  dayNumber: 1,
  title: 'Day one',
  scheduledDate: new Date('2026-12-01T10:00:00Z'),
  endsAt: new Date('2026-12-01T11:00:00Z'),
  status: 'scheduled',
};
const QUESTIONS = Array.from({ length: 5 }, (_, index) => ({
  prompt: `Question ${index + 1}`,
  options: ['A', 'B', 'C', 'D'] as [string, string, string, string],
  correctOption: index % 4,
}));

beforeEach(() => {
  vi.clearAllMocks();
  db.courseSession.findUnique.mockResolvedValue(ENDED_CLASS);
  db.assessment.create.mockResolvedValue({ id: 'assessment-1' });
  db.enrollment.count.mockResolvedValue(1);
  db.enrollment.findMany.mockResolvedValue([]);
  db.cohortMember.count.mockResolvedValue(1);
  db.cohortMember.findMany.mockResolvedValue([]);
  db.$transaction.mockImplementation(async (callback) => callback(db));
  db.assessment.findUnique.mockResolvedValue({
    id: 'assessment-1',
    courseId: 'course-1',
    courseSessionId: 'class-1',
    cohortId: null,
    type: 'quiz',
    title: 'Day one Daily Quiz',
    maxScore: 5,
    questions: QUESTIONS.map((question, index) => ({
      id: `question-${index + 1}`,
      position: index + 1,
      ...question,
    })),
  });
  db.assessmentSubmission.findUnique.mockResolvedValue(null);
  db.assessmentSubmission.upsert.mockResolvedValue({
    id: 'submission-generic',
    assessmentId: 'assessment-1',
    studentId: 'student-1',
    responseUrl: null,
    notes: 'Completed',
    status: 'submitted',
    score: null,
    feedback: null,
    submittedAt: new Date('2026-12-01T12:00:00Z'),
    gradedAt: null,
  });
  db.assessmentSubmission.create.mockImplementation(async ({ data }) => ({
    id: 'submission-1',
    assessmentId: data.assessmentId,
    studentId: data.studentId,
    responseUrl: data.responseUrl ?? null,
    notes: data.notes ?? null,
    status: data.status,
    score: data.score,
    feedback: null,
    submittedAt: new Date('2026-12-01T12:00:00Z'),
    gradedAt: data.gradedAt,
  }));
});

describe('class daily quiz', () => {
  it('requires exactly five questions, four options and a correct option index', () => {
    expect(createClassQuizSchema.safeParse({ questions: QUESTIONS }).success).toBe(true);
    expect(createClassQuizSchema.safeParse({ questions: QUESTIONS.slice(0, 4) }).success).toBe(false);
    expect(
      createClassQuizSchema.safeParse({
        questions: QUESTIONS.map((question, index) =>
          index === 0 ? { ...question, options: ['A', 'B', 'C'] } : question
        ),
      }).success
    ).toBe(false);
    expect(
      createClassQuizSchema.safeParse({
        questions: QUESTIONS.map((question, index) =>
          index === 0 ? { ...question, correctOption: 4 } : question
        ),
      }).success
    ).toBe(false);
  });

  it('rejects publishing before the linked class ends', async () => {
    db.courseSession.findUnique.mockResolvedValue({
      ...ENDED_CLASS,
      endsAt: new Date(Date.now() + 60_000),
    });

    await expect(
      createClassQuiz('class-1', VIEWER, { questions: QUESTIONS })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(db.assessment.create).not.toHaveBeenCalled();
  });

  it('creates a course-linked quiz with a maximum score of five', async () => {
    await createClassQuiz('class-1', VIEWER, { questions: QUESTIONS });

    expect(db.assessment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        courseId: 'course-1',
        courseSessionId: 'class-1',
        type: 'quiz',
        maxScore: 5,
        questions: {
          create: QUESTIONS.map((question, index) => ({
            ...question,
            position: index + 1,
          })),
        },
      }),
    });
  });

  it('creates a PDF class assignment only after the class and notifies the eligible course students', async () => {
      db.enrollment.findMany.mockResolvedValue([{ studentId: 'student-1' }]);
      db.cohortMember.findMany.mockResolvedValue([{ studentId: 'student-2' }]);

      await (await import('./assessment.service.js')).createAssessment('course-1', VIEWER, {
        title: 'Written answers',
        type: 'assignment',
        scheduledDate: ENDED_CLASS.scheduledDate.toISOString(),
        dueDate: new Date(Date.now() + 86_400_000).toISOString(),
        maxScore: 20,
        attachmentUrl: 'https://res.cloudinary.com/test-cloud/raw/upload/paper.pdf',
        courseSessionId: 'class-1',
      });

      expect(db.assessment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          courseId: 'course-1',
          courseSessionId: 'class-1',
          type: 'assignment',
          maxScore: 20,
          scheduledDate: ENDED_CLASS.endsAt,
        }),
      });
      expect(db.notification.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ userId: 'student-1', type: 'resource_shared' }),
          expect.objectContaining({ userId: 'student-2', type: 'resource_shared' }),
        ]),
      });
    });

  it('rejects class assignment publication before the class ends or with a non-Cloudinary PDF URL', async () => {
      const { createAssessment } = await import('./assessment.service.js');
      db.courseSession.findUnique.mockResolvedValue({
        ...ENDED_CLASS,
        endsAt: new Date(Date.now() + 60_000),
      });
      await expect(
        createAssessment('course-1', VIEWER, {
          title: 'Written answers',
          type: 'assignment',
          scheduledDate: ENDED_CLASS.scheduledDate.toISOString(),
          dueDate: new Date(Date.now() + 86_400_000).toISOString(),
          maxScore: 20,
          attachmentUrl: 'https://res.cloudinary.com/test-cloud/raw/upload/paper.pdf',
          courseSessionId: 'class-1',
        })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(db.assessment.create).not.toHaveBeenCalled();

      db.courseSession.findUnique.mockResolvedValue(ENDED_CLASS);
      await expect(
        createAssessment('course-1', VIEWER, {
          title: 'Written answers',
          type: 'assignment',
          scheduledDate: ENDED_CLASS.scheduledDate.toISOString(),
          dueDate: new Date(Date.now() + 86_400_000).toISOString(),
          maxScore: 20,
          attachmentUrl: 'https://attacker.example/paper.pdf',
          courseSessionId: 'class-1',
        })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(db.assessment.create).not.toHaveBeenCalled();
  });

  it('scores submitted answers and persists one immutable attempt', async () => {
    const result = await submit('assessment-1', 'student-1', {
      answers: [0, 2, 2, 1, 0],
    });

    expect(result.score).toBe(3);
    expect(db.assessmentSubmission.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        assessmentId: 'assessment-1',
        studentId: 'student-1',
        answers: [0, 2, 2, 1, 0],
        score: 3,
        status: 'graded',
      }),
    });
    expect(db.assessmentSubmission.create).not.toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.anything() })
    );
  });

  it('shows quiz questions to enrolled students without exposing correct answers', async () => {
    db.enrollment.findMany.mockResolvedValue([{ courseId: 'course-1' }]);
    db.assessment.findMany.mockResolvedValue([
      {
        id: 'assessment-1',
        courseId: 'course-1',
        courseSessionId: 'class-1',
        cohortId: null,
        title: 'Day one Daily Quiz',
        type: 'quiz',
        instructions: null,
        maxScore: 5,
        attachmentUrl: null,
        scheduledDate: ENDED_CLASS.scheduledDate,
        dueDate: null,
        course: { title: 'Course' },
        cohort: null,
        submissions: [],
        questions: QUESTIONS.map((question, index) => ({
          id: `question-${index + 1}`,
          position: index + 1,
          ...question,
        })),
      },
    ]);

    const assessments = await listMyAssessments('student-1');

    expect(assessments[0]?.questions).toHaveLength(5);
    expect(assessments[0]?.questions?.[0]).not.toHaveProperty('correctOption');
    expect(assessments[0]?.questions?.[0]?.options).toHaveLength(4);
  });

  it('rejects a second quiz attempt', async () => {
    db.assessmentSubmission.findUnique.mockResolvedValue({ id: 'existing-attempt' });

    await expect(
      submit('assessment-1', 'student-1', { answers: [0, 2, 2, 1, 0] })
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(db.assessmentSubmission.create).not.toHaveBeenCalled();
  });

  it('keeps existing non-class assessment submissions on the existing upsert path', async () => {
    db.assessment.findUnique.mockResolvedValue({
      id: 'assessment-1',
      courseId: 'course-1',
      courseSessionId: null,
      type: 'assignment',
      cohortId: null,
      title: 'Assignment',
      maxScore: 100,
      questions: [],
    });

    await submit('assessment-1', 'student-1', { notes: 'Completed' });

    expect(db.assessmentSubmission.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ notes: 'Completed' }),
        update: expect.objectContaining({ notes: 'Completed' }),
      })
    );
  });

  it('keeps the existing editable-until-graded policy for class assignments and enforces their due date', async () => {
    db.assessment.findUnique.mockResolvedValue({
      id: 'assessment-1',
      courseId: 'course-1',
      courseSessionId: 'class-1',
      cohortId: null,
      type: 'assignment',
      title: 'Question paper',
      maxScore: 20,
      dueDate: new Date(Date.now() + 60_000),
      questions: [],
    });

    await submit('assessment-1', 'student-1', { notes: 'My written response' });
    expect(db.assessmentSubmission.upsert).toHaveBeenCalled();

    db.assessment.findUnique.mockResolvedValue({
      id: 'assessment-1',
      courseId: 'course-1',
      courseSessionId: 'class-1',
      cohortId: null,
      type: 'assignment',
      title: 'Question paper',
      maxScore: 20,
      dueDate: new Date(Date.now() - 60_000),
      questions: [],
    });
    db.assessmentSubmission.upsert.mockClear();
    await expect(
      submit('assessment-1', 'student-1', { notes: 'Late response' })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(db.assessmentSubmission.upsert).not.toHaveBeenCalled();
  });

  it('scores a planned quiz whose questions are stored inline, against its own maximum score', async () => {
    db.assessment.findUnique.mockResolvedValue({
      id: 'assessment-1',
      courseId: 'course-1',
      courseSessionId: 'class-1',
      cohortId: null,
      type: 'quiz',
      title: 'Planned quiz',
      maxScore: 20,
      quizQuestions: QUESTIONS,
      questions: [],
    });

    const result = await submit('assessment-1', 'student-1', { quizAnswers: [0, 1, 1, 3, 0] });

    expect(result.score).toBe(16);
    expect(db.assessmentSubmission.create).toHaveBeenCalledOnce();
  });

  it('still accepts a link or notes for quizzes created before questions existed', async () => {
    db.assessment.findUnique.mockResolvedValue({
      id: 'assessment-1',
      courseId: 'course-1',
      courseSessionId: null,
      cohortId: null,
      type: 'quiz',
      title: 'Old quiz',
      maxScore: 100,
      quizQuestions: null,
      questions: [],
    });

    await submit('assessment-1', 'student-1', { responseUrl: 'https://forms.example/quiz' });
    expect(db.assessmentSubmission.upsert).toHaveBeenCalled();
    await expect(
      submit('assessment-1', 'student-1', { answers: [0, 1, 2, 3, 0] })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('locks work published from a finished class but keeps planned class assignments editable', async () => {
    const { deleteAssessment } = await import('./assessment.service.js');
    const base = { id: 'assessment-1', courseSessionId: 'class-1', type: 'assignment', quizQuestions: null, course: {} };
    db.assessment.findUnique.mockResolvedValue({ ...base, topic: null });
    await expect(deleteAssessment('assessment-1', VIEWER)).rejects.toMatchObject({ statusCode: 400 });
    expect(db.assessment.delete).not.toHaveBeenCalled();

    db.assessment.findUnique.mockResolvedValue({ ...base, topic: 'Data cleaning' });
    await deleteAssessment('assessment-1', VIEWER);
    expect(db.assessment.delete).toHaveBeenCalledOnce();
  });

  it('requires five answer selections in the submission payload', () => {
    expect(submitSchema.safeParse({ answers: [0, 1, 2, 3, 0] }).success).toBe(true);
    expect(submitSchema.safeParse({ answers: [0, 1, 2, 3] }).success).toBe(false);
  });
});
