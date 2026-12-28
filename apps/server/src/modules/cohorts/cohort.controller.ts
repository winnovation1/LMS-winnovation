import type { Request, Response } from 'express';
import type { CohortMemberDto } from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { loadNamedUsers } from '../users/displayName.js';
import {
  addCohortMembersSchema,
  assignCohortMentorSchema,
  createCohortSchema,
  importCohortMembersSchema,
  updateCohortPhaseSchema,
  updateCohortSchema,
} from './cohort.validation.js';
import * as cohortService from './cohort.service.js';
import { cohortPeopleIds, toCohortDetailDto, toCohortDto } from './cohort.mapper.js';

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, 'Not authenticated');
  return req.user;
}

function requireParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) {
    throw new ApiError(400, `Missing required parameter: ${name}`);
  }
  return value;
}

async function respondWithCohort(res: Response, view: cohortService.CohortView, status = 200) {
  const names = await loadNamedUsers(cohortPeopleIds([view]));
  res.status(status).json({ cohort: toCohortDto(view, names) });
}

export async function create(req: Request, res: Response): Promise<void> {
  const input = createCohortSchema.parse(req.body);
  const view = await cohortService.createCohort(input, requireUser(req));
  await respondWithCohort(res, view, 201);
}

export async function options(req: Request, res: Response): Promise<void> {
  const result = await cohortService.getCohortOptions(
    requireUser(req),
    typeof req.query.collegeId === 'string' ? req.query.collegeId : undefined
  );
  res.json({ options: result });
}

export async function list(req: Request, res: Response): Promise<void> {
  const viewer = requireUser(req);
  const views = await cohortService.listCohorts(viewer, {
    collegeId: typeof req.query.collegeId === 'string' ? req.query.collegeId : undefined,
    courseId: typeof req.query.courseId === 'string' ? req.query.courseId : undefined,
  });
  const names = await loadNamedUsers(cohortPeopleIds(views));
  res.json({ cohorts: views.map((view) => toCohortDto(view, names)) });
}

export async function getOne(req: Request, res: Response): Promise<void> {
  const view = await cohortService.getCohort(requireParam(req, 'id'), requireUser(req));
  const names = await loadNamedUsers(cohortPeopleIds([view], true));

  const statusByStudent = new Map<string, CohortMemberDto['enrollmentStatus']>();
  if (view.cohort.courseId) {
    const enrollments = await prisma.enrollment.findMany({
      where: {
        courseId: view.cohort.courseId,
        studentId: { in: view.cohort.members.map((m) => m.studentId) },
      },
      orderBy: { createdAt: 'asc' },
      select: { studentId: true, status: true },
    });
    // Strongest status wins when a student has several rows.
    const rank = { refunded: 0, pending_payment: 1, active: 2, completed: 3 } as const;
    for (const e of enrollments) {
      const current = statusByStudent.get(e.studentId);
      if (!current || rank[e.status] > rank[current]) statusByStudent.set(e.studentId, e.status);
    }
  }

  res.json({ cohort: toCohortDetailDto(view, names, statusByStudent) });
}

export async function update(req: Request, res: Response): Promise<void> {
  const input = updateCohortSchema.parse(req.body);
  const view = await cohortService.updateCohort(requireParam(req, 'id'), input, requireUser(req));
  await respondWithCohort(res, view);
}

export async function listMentorCandidates(req: Request, res: Response): Promise<void> {
  const mentors = await cohortService.listCohortMentorCandidates(
    requireParam(req, 'id'),
    requireUser(req)
  );
  res.json({ mentors });
}

export async function assignMentor(req: Request, res: Response): Promise<void> {
  const input = assignCohortMentorSchema.parse(req.body);
  const view = await cohortService.assignCohortMentor(
    requireParam(req, 'id'),
    input,
    requireUser(req)
  );
  await respondWithCohort(res, view);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await cohortService.deleteCohort(requireParam(req, 'id'));
  res.status(204).end();
}

export async function advancePhase(req: Request, res: Response): Promise<void> {
  const input = updateCohortPhaseSchema.parse(req.body);
  const view = await cohortService.advanceCohortPhase(
    requireParam(req, 'id'),
    input,
    requireUser(req)
  );
  await respondWithCohort(res, view);
}

export async function addMembers(req: Request, res: Response): Promise<void> {
  const input = addCohortMembersSchema.parse(req.body);
  const result = await cohortService.addMembers(requireParam(req, 'id'), input, requireUser(req));
  res.json({ result });
}

export async function importMembers(req: Request, res: Response): Promise<void> {
  const input = importCohortMembersSchema.parse(req.body);
  const result = await cohortService.importMembers(
    requireParam(req, 'id'),
    input,
    requireUser(req)
  );
  res.json({ result });
}

export async function removeMember(req: Request, res: Response): Promise<void> {
  await cohortService.removeMember(
    requireParam(req, 'id'),
    requireParam(req, 'studentId'),
    requireUser(req)
  );
  res.status(204).end();
}
