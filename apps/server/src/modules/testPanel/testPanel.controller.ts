import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import * as service from './testPanel.service.js';
import { bulkQuestionSchema, createInvitationSchema, createTestSchema, generateQuestionsSchema, publicAttemptAnswerSchema, questionSchema, updateTestSchema,createInternalAssignmentSchema, } from './testPanel.validation.js';
import { generateQuestionsWithAI } from './testPanel.ai.service.js';
import * as invitationService from './testPanel.invitation.service.js';
import * as attemptService from './testPanel.attempt.service.js';
import * as internalAttemptService from './testPanel.internal-attempt.service.js';

function param(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) throw new ApiError(400, `Missing required parameter: ${name}`);
  return value;
}

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) throw new ApiError(401, 'Not authenticated');
  return req.user;
}

export async function summary(_req: Request, res: Response): Promise<void> {
  res.json({ summary: await service.getSummary() });
}

export async function listTests(_req: Request, res: Response): Promise<void> {
  res.json({ tests: await service.listTests() });
}

export async function getTest(req: Request, res: Response): Promise<void> {
  res.json({ test: await service.getTest(param(req, 'testId')) });
}

export async function createTest(req: Request, res: Response): Promise<void> {
  const input = createTestSchema.parse(req.body);
  res.status(201).json({ test: await service.createTest(requireUser(req), input) });
}

export async function updateTest(req: Request, res: Response): Promise<void> {
  const input = updateTestSchema.parse(req.body);
  res.json({ test: await service.updateTest(param(req, 'testId'), input) });
}

export async function deleteTest(req: Request, res: Response): Promise<void> {
  await service.deleteTest(param(req, 'testId'));
  res.status(204).end();
}

export async function publishTest(req: Request, res: Response): Promise<void> {
  res.json({ test: await service.publishTest(param(req, 'testId')) });
}

export async function unpublishTest(req: Request, res: Response): Promise<void> {
  res.json({ test: await service.unpublishTest(param(req, 'testId')) });
}


export async function updateQuestion(req: Request, res: Response): Promise<void> {
  const input = questionSchema.parse(req.body);
  res.json({ question: await service.updateQuestion(param(req, 'testId'), param(req, 'questionId'), input) });
}

export async function deleteQuestion(req: Request, res: Response): Promise<void> {
  await service.deleteQuestion(param(req, 'testId'), param(req, 'questionId'));
  res.status(204).end();
}

export async function createQuestionsBulk(req: Request, res: Response): Promise<void> {
  const { questions } = bulkQuestionSchema.parse(req.body);
  res.status(201).json({ questions: await service.createQuestionsBulk(param(req, 'testId'), questions) });
}

export async function generateAIQuestions(req: Request, res: Response): Promise<void> {
  const input = generateQuestionsSchema.parse(req.body);
  const questions = await generateQuestionsWithAI(param(req, 'testId'), input);
  res.json({ questions });
}
export async function listAssignments(_req: Request, res: Response): Promise<void> {
  res.json({ assignments: await invitationService.listAssignments() });
}

export async function createInvitation(req: Request, res: Response): Promise<void> {
  const input = createInvitationSchema.parse(req.body);
  const assignment = await invitationService.createInvitation(requireUser(req), input);
  res.status(201).json({ assignment });
}

export async function resendInvitation(req: Request, res: Response): Promise<void> {
  const assignment = await invitationService.resendInvitation(param(req, 'assignmentId'));
  res.json({ assignment });
}

export async function revokeInvitation(req: Request, res: Response): Promise<void> {
  await invitationService.revokeInvitation(param(req, 'assignmentId'));
  res.status(204).end();
}

export async function listInternalAssignments(
  req: Request,
  res: Response,
): Promise<void> {
  const assignments = await service.listInternalAssignments(requireUser(req));

  res.json({ assignments });
}

export async function createInternalAssignment(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createInternalAssignmentSchema.parse(req.body);

  const assignment = await service.createInternalAssignment(
    requireUser(req),
    input,
  );

  res.status(201).json({ assignment });
}
export async function getPublicInvitation(req: Request, res: Response): Promise<void> {
  res.json({ invitation: await invitationService.getPublicInvitation(param(req, 'token')) });
}

export async function acceptPublicInvitation(req: Request, res: Response): Promise<void> {
  res.json({ invitation: await invitationService.acceptPublicInvitation(param(req, 'token')) });
}

export async function startPublicAttempt(req: Request, res: Response): Promise<void> {
  res.status(200).json(await attemptService.startOrResumeAttempt(param(req, 'token')));
}
export async function getPublicAttempt(req: Request, res: Response): Promise<void> {
  res.json(await attemptService.getAttempt(param(req, 'token')));
}
export async function savePublicAnswer(req: Request, res: Response): Promise<void> {
  const { answer } = publicAttemptAnswerSchema.parse(req.body);
  res.json(await attemptService.saveAnswer(param(req, 'token'), param(req, 'questionId'), answer));
}
export async function submitPublicAttempt(req: Request, res: Response): Promise<void> {
  res.json(await attemptService.submitAttempt(param(req, 'token')));
}

// Internal student Test Panel attempts

export async function getMyInternalAssignments(
  req: Request,
  res: Response,
): Promise<void> {
  const assignments = await service.getMyInternalAssignments(requireUser(req));
  res.json({ assignments });
}

export async function startInternalAttempt(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await internalAttemptService.startOrResumeAttempt(
    requireUser(req),
    param(req, 'assignmentId'),
  );

  res.json(result);
}

export async function getInternalAttempt(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await internalAttemptService.getAttempt(
    requireUser(req),
    param(req, 'assignmentId'),
  );

  res.json(result);
}

export async function saveInternalAnswer(
  req: Request,
  res: Response,
): Promise<void> {
  const { answer } = publicAttemptAnswerSchema.parse(req.body);

  const result = await internalAttemptService.saveAnswer(
    requireUser(req),
    param(req, 'assignmentId'),
    param(req, 'questionId'),
    answer,
  );

  res.json(result);
}

export async function submitInternalAttempt(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await internalAttemptService.submitAttempt(
    requireUser(req),
    param(req, 'assignmentId'),
  );

  res.json(result);
}