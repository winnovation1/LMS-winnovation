import type { Request, Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../../utils/ApiError.js';
import * as service from './trainerEnrollmentRequest.service.js';

const createSchema = z.object({
  studentId: z.string().min(1),
});

const decisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, 'Not authenticated');
  return req.user;
}

function requireParam(req: Request, name: string) {
  const value = req.params[name];
  if (!value) throw new ApiError(400, `Missing parameter: ${name}`);
  return value;
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const { studentId } = createSchema.parse(req.body);

  const request = await service.createRequest(
    user.userId,
    requireParam(req, 'id'),
    studentId
  );

  res.status(201).json({ request });
}

export async function listMine(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);

  if (!user.collegeId) {
    throw new ApiError(403, 'This account is not associated with a college');
  }

  const status = z
    .enum(['pending', 'approved', 'rejected', 'paid'])
    .optional()
    .parse(typeof req.query.status === 'string' && req.query.status !== 'all' ? req.query.status : undefined);
  const requests = await service.listCollegeRequests(user.collegeId, status);
  res.json({ requests });
}

export async function decide(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);

  if (!user.collegeId) {
    throw new ApiError(403, 'This account is not associated with a college');
  }

  const { decision } = decisionSchema.parse(req.body);

  const request = await service.decideRequest(
    user.collegeId,
    user.userId,
    requireParam(req, 'id'),
    decision
  );

  res.json({ request });
}
export async function listEligibleStudents(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);

  const students = await service.listEligibleStudents(
    user.userId,
    requireParam(req, 'id')
  );

  res.json({ students });
}
export async function listStudents(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);

  const students = await service.listCollegeStudents(user.userId);

  res.json({ students });
}