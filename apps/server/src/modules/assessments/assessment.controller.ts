import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import {
  createClassQuizSchema,
  createAssessmentSchema,
  gradeSchema,
  submitSchema,
  updateAssessmentSchema,
} from './assessment.validation.js';
import * as assessmentService from './assessment.service.js';
import { toAssessmentDto } from './assessment.mapper.js';

function requireUser(req: Request) {
  if (!req.user) {
    throw new ApiError(401, 'Not authenticated');
  }
  return req.user;
}

function requireParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) {
    throw new ApiError(400, `Missing required parameter: ${name}`);
  }
  return value;
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const input = createAssessmentSchema.parse(req.body);
  const assessment = await assessmentService.createAssessment(requireParam(req, 'id'), user, input);
  res.status(201).json({ assessment: toAssessmentDto(assessment, true) });
}

export async function createClassQuiz(req: Request, res: Response): Promise<void> {
  const assessment = await assessmentService.createClassQuiz(
    requireParam(req, 'sessionId'),
    requireUser(req),
    createClassQuizSchema.parse(req.body)
  );
  res.status(201).json({ assessment: toAssessmentDto(assessment) });
}

export async function list(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const assessments = await assessmentService.listAssessments(requireParam(req, 'id'), user);
  res.json({
    assessments: assessments.map((assessment) => toAssessmentDto(assessment, user.role !== 'student')),
  });
}

export async function update(req: Request, res: Response): Promise<void> {
  const input = updateAssessmentSchema.parse(req.body);
  const assessment = await assessmentService.updateAssessment(
    requireParam(req, 'id'),
    requireUser(req),
    input
  );
  res.json({ assessment: toAssessmentDto(assessment, true) });
}

export async function remove(req: Request, res: Response): Promise<void> {
  await assessmentService.deleteAssessment(requireParam(req, 'id'), requireUser(req));
  res.status(204).end();
}

export async function listManaged(req: Request, res: Response): Promise<void> {
  const assessments = await assessmentService.listManagedAssessments(requireUser(req));
  res.json({ assessments });
}

export async function listMine(req: Request, res: Response): Promise<void> {
  const assessments = await assessmentService.listMyAssessments(requireUser(req).userId);
  res.json({ assessments });
}

export async function listSubmissions(req: Request, res: Response): Promise<void> {
  const submissions = await assessmentService.listSubmissions(
    requireParam(req, 'id'),
    requireUser(req)
  );
  res.json({ submissions });
}

export async function submit(req: Request, res: Response): Promise<void> {
  const input = submitSchema.parse(req.body);
  const submission = await assessmentService.submit(
    requireParam(req, 'id'),
    requireUser(req).userId,
    input
  );
  res.status(201).json({ submission });
}

export async function grade(req: Request, res: Response): Promise<void> {
  const input = gradeSchema.parse(req.body);
  const submission = await assessmentService.grade(
    requireParam(req, 'id'),
    requireParam(req, 'submissionId'),
    requireUser(req),
    input
  );
  res.json({ submission });
}
