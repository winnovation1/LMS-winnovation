
import { Router } from 'express';
import { Role } from '@forge-loom/shared-types';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

import {
  create as createEnrollmentRequest,
  listStudents as listCollegeStudents,
} from '../trainerEnrollmentRequests/trainerEnrollmentRequest.controller.js';

import {
  create,
  getOne,
  list,
  listMine,
  listTeaching,
  update,
  updateStatus,
} from './course.controller.js';

import {
  getRoster,
  listSessions,
} from '../sessions/session.controller.js';

import {
  create as createAssessment,
  list as listAssessments,
} from '../assessments/assessment.controller.js';

export const courseRouter = Router();

// Browse courses
courseRouter.get(
  '/',
  authenticate,
  asyncHandler(list)
);

// Course admin courses
courseRouter.get(
  '/mine',
  authenticate,
  authorize(Role.CourseAdmin),
  asyncHandler(listMine)
);

// Trainer assigned courses
courseRouter.get(
  '/teaching',
  authenticate,
  authorize(Role.Trainer),
  asyncHandler(listTeaching)
);

// Active students from trainer's own college
courseRouter.get(
  '/students',
  authenticate,
  authorize(Role.Trainer),
  asyncHandler(listCollegeStudents)
);

// Trainer requests enrollment for an existing student
courseRouter.post(
  '/:id/enrollment-requests',
  authenticate,
  authorize(Role.Trainer),
  asyncHandler(createEnrollmentRequest)
);

// Course sessions
courseRouter.get(
  '/:id/sessions',
  authenticate,
  asyncHandler(listSessions)
);

// Trainer course roster
courseRouter.get(
  '/:id/roster',
  authenticate,
  authorize(Role.Trainer),
  asyncHandler(getRoster)
);

// Course assessments
courseRouter.get(
  '/:id/assessments',
  authenticate,
  asyncHandler(listAssessments)
);

courseRouter.post(
  '/:id/assessments',
  authenticate,
  asyncHandler(createAssessment)
);

// Get single course
courseRouter.get(
  '/:id',
  authenticate,
  asyncHandler(getOne)
);

// Course management
courseRouter.post(
  '/',
  authenticate,
  authorize(Role.CourseAdmin),
  asyncHandler(create)
);

courseRouter.patch(
  '/:id',
  authenticate,
  authorize(Role.CourseAdmin),
  asyncHandler(update)
);

courseRouter.patch(
  '/:id/status',
  authenticate,
  authorize(Role.CourseAdmin),
  asyncHandler(updateStatus)
);
