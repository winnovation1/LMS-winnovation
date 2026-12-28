import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { ApiError } from '../../utils/ApiError.js';
import type { CreateTestInput, QuestionInput, UpdateTestInput,CreateInternalAssignmentInput, } from './testPanel.validation.js';

const testInclude = {
  createdBy: { select: { id: true, email: true } },
  questions: { orderBy: { position: 'asc' as const }, select: { id: true, prompt: true, type: true, options: true, correctAnswer: true, explanation: true, points: true, position: true, mediaUrls: true, createdAt: true, updatedAt: true } },
};

async function requireTest(testId: string) {
  const test = await prisma.testPanelTest.findUnique({ where: { id: testId } });
  if (!test) throw new ApiError(404, 'Test not found');
  return test;
}

async function requireDraft(testId: string) {
  const test = await requireTest(testId);
  if (test.status !== 'draft') {
    throw new ApiError(409, 'Unpublish this test before changing its questions or settings');
  }
  return test;
}

export async function getSummary() {
  const [totalTests, draftTests, publishedTests, totalQuestions] = await Promise.all([
    prisma.testPanelTest.count(),
    prisma.testPanelTest.count({ where: { status: 'draft' } }),
    prisma.testPanelTest.count({ where: { status: 'published' } }),
    prisma.testPanelQuestion.count(),
  ]);
  return { totalTests, draftTests, publishedTests, totalQuestions };
}

export async function listTests() {
  return prisma.testPanelTest.findMany({
    include: {
      createdBy: { select: { id: true, email: true } },
      _count: { select: { questions: true } },
    },
    orderBy: [{ updatedAt: 'desc' }],
  });
}

export async function getTest(testId: string) {
  const test = await prisma.testPanelTest.findUnique({ where: { id: testId }, include: testInclude });
  if (!test) throw new ApiError(404, 'Test not found');
  return test;
}

export async function createTest(viewer: AuthenticatedUser, input: CreateTestInput) {
  return prisma.testPanelTest.create({
    data: {
      title: input.title,
      description: input.description || null,
      instructions: input.instructions || null,
      durationMinutes: input.durationMinutes,
      createdById: viewer.userId,
    },
    include: testInclude,
  });
}

export async function updateTest(testId: string, input: UpdateTestInput) {
  await requireDraft(testId);
  return prisma.testPanelTest.update({
    where: { id: testId },
    data: {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.description !== undefined && { description: input.description || null }),
      ...(input.instructions !== undefined && { instructions: input.instructions || null }),
      ...(input.durationMinutes !== undefined && { durationMinutes: input.durationMinutes }),
    },
    include: testInclude,
  });
}

export async function deleteTest(testId: string) {
  await requireDraft(testId);

  const assignmentCount = await prisma.testPanelAssignment.count({
    where: { testId },
  });

  if (assignmentCount > 0) {
    throw new ApiError(
      409,
      'This test has invitation history and cannot be deleted',
    );
  }

  const internalAssignmentCount =
    await prisma.testPanelInternalAssignment.count({
      where: { testId },
    });

  if (internalAssignmentCount > 0) {
    throw new ApiError(
      409,
      'This test has batch assignment history and cannot be deleted',
    );
  }

  await prisma.testPanelTest.delete({ where: { id: testId } });
}

export async function publishTest(testId: string) {
  await requireTest(testId);
  const questions = await prisma.testPanelQuestion.findMany({
    where: { testId },
    select: { type: true, options: true, correctAnswer: true },
  });
  if (questions.length === 0) throw new ApiError(400, 'Add at least one question before publishing this test');

  const missingAnswerKeys = questions.filter((question) => {
    const options = question.options;
    const answerKey = question.correctAnswer;

    if (question.type === 'single_choice') {
      return typeof answerKey !== 'string'
        || !Array.isArray(options)
        || !options.includes(answerKey);
    }

    if (question.type === 'multiple_choice') {
      if (
        !Array.isArray(answerKey)
        || answerKey.length === 0
        || !Array.isArray(options)
      ) {
        return true;
      }

      return answerKey.some(
        (answer) => typeof answer !== 'string' || !options.includes(answer)
      );
    }

    return false;
  }).length;

  if (missingAnswerKeys > 0) {
    throw new ApiError(409, `${missingAnswerKeys} multiple-choice question(s) still need a verified answer key before publishing`);
  }

  return prisma.testPanelTest.update({ where: { id: testId }, data: { status: 'published' }, include: testInclude });
}

export async function unpublishTest(testId: string) {
  await requireTest(testId);
  const activeInvitations = await prisma.testPanelAssignment.count({ where: { testId, status: { in: ['invited', 'accepted'] } } });
  if (activeInvitations > 0) throw new ApiError(409, 'Revoke or let active candidate invitations expire before unpublishing this test');
  const internalAssignmentCount =
  await prisma.testPanelInternalAssignment.count({ where: { testId } });

  if (internalAssignmentCount > 0) {
  throw new ApiError(409, 'This test is assigned to batches and cannot be unpublished');
  }
  return prisma.testPanelTest.update({ where: { id: testId }, data: { status: 'draft' }, include: testInclude });
}

function questionData(input: QuestionInput) {
  return {
    prompt: input.prompt,
    type: input.type,
    options: input.options === undefined ? Prisma.DbNull : (input.options as Prisma.InputJsonValue),
    correctAnswer: input.correctAnswer === undefined ? Prisma.DbNull : (input.correctAnswer as Prisma.InputJsonValue),
    explanation: input.explanation || null,
    points: input.points,
    ...(input.position !== undefined && { position: input.position }),
    mediaUrls: input.mediaUrls ?? [],
  };
}


export async function createQuestionsBulk(testId: string, inputs: QuestionInput[]) {
  await requireDraft(testId);
  const last = await prisma.testPanelQuestion.findFirst({ where: { testId }, orderBy: { position: 'desc' }, select: { position: true } });
  const firstPosition = last ? last.position + 1 : 0;
  return prisma.$transaction(
    inputs.map((input, index) =>
      prisma.testPanelQuestion.create({
        data: { ...questionData(input), position: firstPosition + index, testId },
      })
    )
  );
}

export async function updateQuestion(testId: string, questionId: string, input: QuestionInput) {
  await requireDraft(testId);
  const existing = await prisma.testPanelQuestion.findFirst({ where: { id: questionId, testId }, select: { id: true } });
  if (!existing) throw new ApiError(404, 'Question not found');
  return prisma.testPanelQuestion.update({ where: { id: questionId }, data: questionData(input) });
}

export async function deleteQuestion(testId: string, questionId: string) {
  await requireDraft(testId);
  const result = await prisma.testPanelQuestion.deleteMany({ where: { id: questionId, testId } });
  if (result.count === 0) throw new ApiError(404, 'Question not found');
}
export async function createInternalAssignment(
  viewer: AuthenticatedUser,
  input: CreateInternalAssignmentInput,
) {
  // Verify that the test exists and is published.
  const test = await prisma.testPanelTest.findUnique({
    where: { id: input.testId },
    select: { id: true, status: true },
  });

  if (!test) {
    throw new ApiError(404, 'Test not found');
  }

  if (test.status !== 'published') {
    throw new ApiError(409, 'Only published tests can be assigned');
  }

  // Verify that the batch belongs to this Trainer and has a course.
  const cohort = await prisma.cohort.findFirst({
    where: {
      id: input.cohortId,
      courseId: { not: null },
      OR: [
        { trainerId: viewer.userId },
        { course: { is: { trainerId: viewer.userId } } },
      ],
    },
    select: {
      id: true,
      name: true,
      courseId: true,
    },
  });

  if (!cohort) {
    throw new ApiError(
      404,
      'Batch not found, not assigned to you, or has no associated course',
    );
  }

  try {
    return await prisma.testPanelInternalAssignment.create({
      data: {
        testId: input.testId,
        cohortId: input.cohortId,
        assignedById: viewer.userId,
      },
      include: {
        test: {
          select: {
            id: true,
            title: true,
            durationMinutes: true,
          },
        },
        cohort: {
          select: {
            id: true,
            name: true,
            courseId: true,
          },
        },
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ApiError(409, 'This test is already assigned to this batch');
    }

    throw error;
  }
}

export async function listInternalAssignments(viewer: AuthenticatedUser) {
  return prisma.testPanelInternalAssignment.findMany({
    where: {
      assignedById: viewer.userId,
    },
    include: {
      test: {
        select: {
          id: true,
          title: true,
          status: true,
        },
      },
      cohort: {
        select: {
          id: true,
          name: true,
          courseId: true,
        },
      },
    },
    orderBy: {
      createdAt: 'desc',
    },
  });
}
export async function getMyInternalAssignments(
  viewer: AuthenticatedUser,
) {
  return prisma.testPanelInternalAssignment.findMany({
    where: {
      cohort: {
        members: {
          some: {
            studentId: viewer.userId,
          },
        },
      },
      test: {
        status: 'published',
      },
    },
    include: {
      test: {
        select: {
          id: true,
          title: true,
          description: true,
          durationMinutes: true,
        },
      },
      cohort: {
        select: {
          id: true,
          name: true,
          courseId: true,
        },
      },
      attempts: {
        where: {
          studentId: viewer.userId,
        },
        select: {
          id: true,
          status: true,
          startedAt: true,
          deadlineAt: true,
          submittedAt: true,
        },
      },
    },
    orderBy: {
      createdAt: 'desc',
    },
  });
}