import type { Request, Response } from 'express';
import { z } from 'zod';

import { ApiError } from '../../utils/ApiError.js';

import {
  createSessionSchema,
  markAttendanceSchema,
  updateSessionSchema,
} from './session.validation.js';

import * as sessionService from './session.service.js';
import * as classActivityService from './classActivity.service.js';

import {
  toAttendanceHistoryEntryDto,
  toSessionDto,
} from './session.mapper.js';

function requireUser(req: Request) {
  if (!req.user) {
    throw new ApiError(401, 'Not authenticated');
  }

  return req.user;
}

function requireParam(req: Request, name: string): string {
  const value = req.params[name];

  if (!value) {
    throw new ApiError(
      400,
      `Missing required parameter: ${name}`
    );
  }

  return value;
}

// GET /api/courses/:id/sessions
export async function listSessions(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);
  const courseId = requireParam(req, 'id');

  const sessions = await sessionService.listCourseSessions(
    courseId,
    user
  );

  res.json({
    sessions: sessions.map(toSessionDto),
  });
}

// POST /api/courses/:id/sessions
export async function createCourseSession(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);
  const courseId = requireParam(req, 'id');
  const input = createSessionSchema.parse(req.body);

  const session = await sessionService.createCourseSession(
    courseId,
    user.userId,
    input
  );

  res.status(201).json({
    session: toSessionDto(session),
  });
}

// GET /api/courses/:id/roster
export async function getRoster(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);
  const courseId = requireParam(req, 'id');

  const roster = await sessionService.getRoster(
    courseId,
    user.userId
  );

  res.json({ roster });
}

// PATCH /api/sessions/:id
export async function updateSession(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);
  const sessionId = requireParam(req, 'id');

  const input = updateSessionSchema.parse(req.body);

  const session = await sessionService.updateSession(
    sessionId,
    user.userId,
    input
  );

  res.json({
    session: toSessionDto(session),
  });
}

// POST /api/sessions/:id/attendance
export async function markAttendance(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);
  const sessionId = requireParam(req, 'id');

  const input = markAttendanceSchema.parse(req.body);

  const session = await sessionService.markAttendance(
    sessionId,
    user.userId,
    input
  );

  res.json({
    session: toSessionDto(session),
  });
}

// GET /api/sessions/:id/attendance
// Returns attendance records already saved for this session.
export async function getSessionAttendance(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);
  const sessionId = requireParam(req, 'id');

  const records = await sessionService.getSessionAttendance(
    sessionId,
    user.userId
  );

  res.json({ records });
}

// GET /api/students/:id/attendance?courseId=...
export async function getStudentAttendance(
  req: Request,
  res: Response
): Promise<void> {
  const user = requireUser(req);
  // `me` is the student's own history (the Tracker page asks for it that way).
  const rawId = requireParam(req, 'id');
  const studentId = rawId === 'me' ? user.userId : rawId;
  const courseId = req.query.courseId;

  if (typeof courseId !== 'string' || !courseId.trim()) {
    throw new ApiError(
      400,
      'Missing required query parameter: courseId'
    );
  }

  const rows = await sessionService.getStudentAttendance(
    studentId,
    courseId,
    user
  );

  res.json({
    attendance: rows.map(toAttendanceHistoryEntryDto),
  });
}

export async function getMyClassroom(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  res.json({ courses: await classActivityService.listStudentClassroom(user.userId) });
}

export async function getCourseClassActivity(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const courseId = z.string().min(1).optional().parse(req.query.courseId);
  res.json({ activity: await classActivityService.listCourseClassActivity(user, courseId) });
}