import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';

const hashToken = (token: string) => {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new ApiError(404, 'Invitation not found');
  return createHash('sha256').update(token).digest('hex');
};
async function assignmentFor(token: string) {
  const assignment = await prisma.testPanelAssignment.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { test: { include: { questions: { orderBy: { position: 'asc' } } } } },
  });
  if (!assignment || assignment.status === 'revoked' || assignment.revokedAt) throw new ApiError(404, 'Invitation not found');
  if (assignment.status !== 'accepted') throw new ApiError(403, 'Accept your invitation before starting the test.');
  if (assignment.emailStatus !== 'sent') throw new ApiError(403, 'This invitation is not ready. Contact the trainer.');
  if (assignment.test.status !== 'published') throw new ApiError(409, 'This test is no longer available.');
  if (!assignment.test.questions.length) throw new ApiError(409, 'This test has no questions.');
  return assignment;
}
const safeQuestion = (q: any) => ({
  id: q.id, prompt: q.prompt, type: q.type,
  options: Array.isArray(q.options) ? q.options.filter((v: unknown): v is string => typeof v === 'string') : null,
  points: q.points, position: q.position, mediaUrls: q.mediaUrls,
});
function result(assignment: any, attempt: any) {
  return {
    attempt: {
      id: attempt.id, status: attempt.status, startedAt: attempt.startedAt.toISOString(),
      deadlineAt: attempt.deadlineAt.toISOString(), submittedAt: attempt.submittedAt?.toISOString() ?? null,
      answers: attempt.answers.map((a: any) => ({ questionId: a.questionId, answer: a.answer, savedAt: a.savedAt.toISOString() })),
    },
    test: { title: assignment.test.title, durationMinutes: assignment.test.durationMinutes, questions: assignment.test.questions.map(safeQuestion) },
  };
}
async function load(token: string) {
  const assignment = await assignmentFor(token);
  let attempt = await prisma.testPanelAttempt.findUnique({
    where: { assignmentId: assignment.id }, include: { answers: { orderBy: { savedAt: 'asc' } } },
  });
  if (!attempt) throw new ApiError(404, 'Start the test before requesting the attempt.');
  if (attempt.status === 'in_progress' && attempt.deadlineAt.getTime() <= Date.now()) {
    attempt = await prisma.testPanelAttempt.update({ where: { id: attempt.id }, data: { status: 'expired' }, include: { answers: true } });
  }
  return { assignment, attempt };
}
export async function startOrResumeAttempt(token: string) {
  const assignment = await assignmentFor(token);
  let attempt = await prisma.testPanelAttempt.findUnique({ where: { assignmentId: assignment.id }, include: { answers: true } });
  if (!attempt) {
    const startedAt = new Date();
    try {
      attempt = await prisma.testPanelAttempt.create({
        data: { assignmentId: assignment.id, testId: assignment.testId, startedAt, deadlineAt: new Date(startedAt.getTime() + assignment.test.durationMinutes * 60000) },
        include: { answers: true },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      attempt = await prisma.testPanelAttempt.findUnique({ where: { assignmentId: assignment.id }, include: { answers: true } });
      if (!attempt) throw error;
    }
  }
  if (attempt.status === 'in_progress' && attempt.deadlineAt.getTime() <= Date.now()) {
    attempt = await prisma.testPanelAttempt.update({ where: { id: attempt.id }, data: { status: 'expired' }, include: { answers: true } });
  }
  return result(assignment, attempt);
}
export async function getAttempt(token: string) {
  const { assignment, attempt } = await load(token);
  return result(assignment, attempt);
}
export async function saveAnswer(token: string, questionId: string, answer: string | string[]) {
  const { assignment, attempt } = await load(token);
  if (attempt.status !== 'in_progress' || attempt.deadlineAt.getTime() <= Date.now()) throw new ApiError(409, 'This test attempt is closed.');
  const question = assignment.test.questions.find((q: any) => q.id === questionId);
  if (!question) throw new ApiError(404, 'Question not found in this test.');
  const options = Array.isArray(question.options) ? question.options.filter((v: unknown): v is string => typeof v === 'string') : [];
  if (question.type === 'single_choice') {
    if (typeof answer !== 'string' || (answer !== '' && !options.includes(answer))) throw new ApiError(400, 'Choose a valid option.');
  } else if (question.type === 'multiple_choice') {
    if (!Array.isArray(answer) || answer.some((v) => !options.includes(v)) || new Set(answer).size !== answer.length) throw new ApiError(400, 'Choose valid, unique options.');
  } else if (question.type === 'short_answer') {
    if (typeof answer !== 'string' || answer.length > 10000) throw new ApiError(400, 'Enter a valid answer.');
  } else throw new ApiError(400, 'Unsupported question type.');
  await prisma.testPanelAnswer.upsert({
    where: { attemptId_questionId: { attemptId: attempt.id, questionId } },
    create: { attemptId: attempt.id, questionId, answer: answer as Prisma.InputJsonValue, savedAt: new Date() },
    update: { answer: answer as Prisma.InputJsonValue, savedAt: new Date() },
  });
  return { saved: true };
}
export async function submitAttempt(token: string) {
  const { assignment, attempt } = await load(token);
  if (attempt.status === 'in_progress') {
    const status = attempt.deadlineAt.getTime() <= Date.now() ? 'expired' : 'submitted';
    const updated = await prisma.testPanelAttempt.update({
      where: { id: attempt.id }, data: { status, submittedAt: status === 'submitted' ? new Date() : null },
      include: { answers: { orderBy: { savedAt: 'asc' } } },
    });
    return result(assignment, updated);
  }
  return result(assignment, attempt);
}
