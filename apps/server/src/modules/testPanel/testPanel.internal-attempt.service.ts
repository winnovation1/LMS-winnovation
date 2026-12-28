
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { requireCourse } from '../courses/courseAccess.js';
import { loadCompletion } from '../progress/courseCompletion.js';

async function assignmentFor(
  viewer: AuthenticatedUser,
  assignmentId: string,
) {
  const assignment = await prisma.testPanelInternalAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      test: {
        include: {
          questions: { orderBy: { position: 'asc' } },
        },
      },
      cohort: {
        select: {
          id: true,
          courseId: true,
        },
      },
    },
  });

  if (!assignment) {
    throw new ApiError(404, 'Test assignment not found.');
  }

  if (assignment.test.status !== 'published') {
    throw new ApiError(409, 'This test is no longer available.');
  }

  if (!assignment.test.questions.length) {
    throw new ApiError(409, 'This test has no questions.');
  }

  const courseId = assignment.cohort.courseId;

  if (!courseId) {
    throw new ApiError(409, 'This batch has no associated course.');
  }

  // Verify that the student belongs to the assigned batch.
  const membership = await prisma.cohortMember.findUnique({
    where: {
      cohortId_studentId: {
        cohortId: assignment.cohort.id,
        studentId: viewer.userId,
      },
    },
    select: { studentId: true },
  });

  if (!membership) {
    throw new ApiError(403, 'You are not a member of this batch.');
  }

  // Verify that the student has an access-granting enrollment.
  const enrollment = await prisma.enrollment.findFirst({
    where: {
      studentId: viewer.userId,
      courseId,
      status: { in: ['active', 'completed'] },
    },
    select: { id: true },
  });

  if (!enrollment) {
    throw new ApiError(403, 'You are not enrolled in this course.');
  }

  // Verify full course completion using the existing server-side logic.
  const course = await requireCourse(courseId);
  const completion = await loadCompletion(course, viewer.userId);

  if (!completion.isComplete) {
    throw new ApiError(
      403,
      'Complete the entire course before attempting this test.',
    );
  }

  return assignment;
}

const safeQuestion = (question: any) => ({
  id: question.id,
  prompt: question.prompt,
  type: question.type,
  options: Array.isArray(question.options)
    ? question.options.filter(
        (value: unknown): value is string => typeof value === 'string',
      )
    : null,
  points: question.points,
  position: question.position,
  mediaUrls: question.mediaUrls,
});

function result(assignment: any, attempt: any) {
  return {
    attempt: {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt.toISOString(),
      deadlineAt: attempt.deadlineAt.toISOString(),
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      answers: attempt.answers.map((answer: any) => ({
        questionId: answer.questionId,
        answer: answer.answer,
        savedAt: answer.savedAt.toISOString(),
      })),
    },
    test: {
      title: assignment.test.title,
      durationMinutes: assignment.test.durationMinutes,
      questions: assignment.test.questions.map(safeQuestion),
    },
  };
}

async function load(
  viewer: AuthenticatedUser,
  assignmentId: string,
) {
  const assignment = await assignmentFor(viewer, assignmentId);

  let attempt = await prisma.testPanelInternalAttempt.findUnique({
    where: {
      assignmentId_studentId: {
        assignmentId: assignment.id,
        studentId: viewer.userId,
      },
    },
    include: {
      answers: { orderBy: { savedAt: 'asc' } },
    },
  });

  if (!attempt) {
    throw new ApiError(404, 'Start the test before requesting the attempt.');
  }

  if (
    attempt.status === 'in_progress' &&
    attempt.deadlineAt.getTime() <= Date.now()
  ) {
    attempt = await prisma.testPanelInternalAttempt.update({
      where: { id: attempt.id },
      data: { status: 'expired' },
      include: {
        answers: { orderBy: { savedAt: 'asc' } },
      },
    });
  }

  return { assignment, attempt };
}

export async function startOrResumeAttempt(
  viewer: AuthenticatedUser,
  assignmentId: string,
) {
  const assignment = await assignmentFor(viewer, assignmentId);

  let attempt = await prisma.testPanelInternalAttempt.findUnique({
    where: {
      assignmentId_studentId: {
        assignmentId: assignment.id,
        studentId: viewer.userId,
      },
    },
    include: { answers: true },
  });

  if (!attempt) {
    const startedAt = new Date();

    try {
      attempt = await prisma.testPanelInternalAttempt.create({
        data: {
          assignmentId: assignment.id,
          studentId: viewer.userId,
          testId: assignment.testId,
          startedAt,
          deadlineAt: new Date(
            startedAt.getTime() +
              assignment.test.durationMinutes * 60000,
          ),
        },
        include: { answers: true },
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      ) {
        throw error;
      }

      // Another request may have created the attempt simultaneously.
      attempt = await prisma.testPanelInternalAttempt.findUnique({
        where: {
          assignmentId_studentId: {
            assignmentId: assignment.id,
            studentId: viewer.userId,
          },
        },
        include: { answers: true },
      });

      if (!attempt) throw error;
    }
  }

  if (
    attempt.status === 'in_progress' &&
    attempt.deadlineAt.getTime() <= Date.now()
  ) {
    attempt = await prisma.testPanelInternalAttempt.update({
      where: { id: attempt.id },
      data: { status: 'expired' },
      include: { answers: true },
    });
  }

  return result(assignment, attempt);
}

export async function getAttempt(
  viewer: AuthenticatedUser,
  assignmentId: string,
) {
  const { assignment, attempt } = await load(viewer, assignmentId);
  return result(assignment, attempt);
}

export async function saveAnswer(
  viewer: AuthenticatedUser,
  assignmentId: string,
  questionId: string,
  answer: string | string[],
) {
  const { assignment, attempt } = await load(viewer, assignmentId);

  if (
    attempt.status !== 'in_progress' ||
    attempt.deadlineAt.getTime() <= Date.now()
  ) {
    throw new ApiError(409, 'This test attempt is closed.');
  }

  const question = assignment.test.questions.find(
    (item: any) => item.id === questionId,
  );

  if (!question) {
    throw new ApiError(404, 'Question not found in this test.');
  }

  const options = Array.isArray(question.options)
    ? question.options.filter(
        (value: unknown): value is string => typeof value === 'string',
      )
    : [];

  if (question.type === 'single_choice') {
    if (
      typeof answer !== 'string' ||
      (answer !== '' && !options.includes(answer))
    ) {
      throw new ApiError(400, 'Choose a valid option.');
    }
  } else if (question.type === 'multiple_choice') {
    if (
      !Array.isArray(answer) ||
      answer.some((value) => !options.includes(value)) ||
      new Set(answer).size !== answer.length
    ) {
      throw new ApiError(400, 'Choose valid, unique options.');
    }
  } else if (question.type === 'short_answer') {
    if (typeof answer !== 'string' || answer.length > 10000) {
      throw new ApiError(400, 'Enter a valid answer.');
    }
  } else {
    throw new ApiError(400, 'Unsupported question type.');
  }

  await prisma.testPanelInternalAnswer.upsert({
    where: {
      attemptId_questionId: {
        attemptId: attempt.id,
        questionId,
      },
    },
    create: {
      attemptId: attempt.id,
      questionId,
      answer: answer as Prisma.InputJsonValue,
      savedAt: new Date(),
    },
    update: {
      answer: answer as Prisma.InputJsonValue,
      savedAt: new Date(),
    },
  });

  return { saved: true };
}

export async function submitAttempt(
  viewer: AuthenticatedUser,
  assignmentId: string,
) {
  const { assignment, attempt } = await load(viewer, assignmentId);

  if (attempt.status === 'in_progress') {
    const status =
      attempt.deadlineAt.getTime() <= Date.now()
        ? 'expired'
        : 'submitted';

    const updated = await prisma.testPanelInternalAttempt.update({
      where: { id: attempt.id },
      data: {
        status,
        submittedAt: status === 'submitted' ? new Date() : null,
      },
      include: {
        answers: { orderBy: { savedAt: 'asc' } },
      },
    });

    return result(assignment, updated);
  }

  return result(assignment, attempt);
}
