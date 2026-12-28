
import { Router } from 'express';
import { Role } from '@forge-loom/shared-types';

import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

import {
  getMyClassroom,
  getSessionAttendance,
  getStudentAttendance,
  markAttendance,
  updateSession,
} from './session.controller.js';

export const sessionRouter = Router();

sessionRouter.patch(
  '/:id',
  authenticate,
  authorize(Role.Trainer, Role.CourseAdmin),
  asyncHandler(updateSession)
);

sessionRouter.post(
  '/:id/attendance',
  authenticate,
  authorize(Role.Trainer),
  asyncHandler(markAttendance)
);

// Get previously saved attendance for a session.
sessionRouter.get(
  '/:id/attendance',
  authenticate,
  authorize(Role.Trainer),
  asyncHandler(getSessionAttendance)
);

// Student attendance history.
export const studentAttendanceRouter = Router();

studentAttendanceRouter.get(
  '/me/classroom',
  authenticate,
  authorize(Role.Student),
  asyncHandler(getMyClassroom)
);

studentAttendanceRouter.get(
  '/:id/attendance',
  authenticate,
  asyncHandler(getStudentAttendance)
);
