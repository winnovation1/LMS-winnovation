import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import {
  createPersonSchema,
  peopleRoleQuerySchema,
  updatePersonSchema,
  updateUserStatusSchema,
} from './admin.validation.js';
import * as peopleService from './people.service.js';
import * as adminService from './admin.service.js';
import { getAnalytics as getAnalyticsData } from './analytics.service.js';
import { toAdminUserRowDto } from './admin.mapper.js';

function requireParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) {
    throw new ApiError(400, `Missing required parameter: ${name}`);
  }
  return value;
}

export async function nationalStats(_req: Request, res: Response): Promise<void> {
  const stats = await adminService.getNationalStats();
  res.json(stats);
}

export async function getAnalytics(req: Request, res: Response): Promise<void> {
  const rawDays = req.query.days;
  const days = rawDays === undefined ? 7 : Number(rawDays);

  if (![7, 30, 90].includes(days)) {
    throw new ApiError(400, 'Days must be 7, 30, or 90');
  }

  const analytics = await getAnalyticsData(days);
  res.json(analytics);
}

export async function listUsers(_req: Request, res: Response): Promise<void> {
  const rows = await adminService.listUsers();
  res.json({ users: rows.map(toAdminUserRowDto) });
}

export async function updateUserStatus(req: Request, res: Response): Promise<void> {
  const userId = requireParam(req, 'id');
  const input = updateUserStatusSchema.parse(req.body);
  const user = await adminService.updateUserStatus(userId, input);
  res.json({ user: toAdminUserRowDto({ user, collegeName: null }) });
}

export async function listPeople(req: Request, res: Response): Promise<void> {
  const { role } = peopleRoleQuerySchema.parse(req.query);
  const people = await peopleService.listPeople(role as peopleService.ManagedPeopleRole);
  res.json({ people });
}

export async function createPerson(req: Request, res: Response): Promise<void> {
  const input = createPersonSchema.parse(req.body);
  const result = await peopleService.createPerson(input);
  res.status(201).json(result);
}

export async function updatePerson(req: Request, res: Response): Promise<void> {
  const input = updatePersonSchema.parse(req.body);
  const person = await peopleService.updatePerson(requireParam(req, 'id'), input);
  res.json({ person });
}

export async function listCourses(req: Request, res: Response): Promise<void> {
  if (!req.user) throw new ApiError(401, 'Not authenticated');
  const courses = await peopleService.listAllCourses(req.user.userId);
  res.json({ courses });
}
