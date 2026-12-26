
import { Router } from 'express';
import { Role } from '@forge-loom/shared-types';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

import {
  create as createEnrollmentRequest,
  listStudents as listCollegeStudents,
  confirmBulk as confirmBulkEnrollmentRequests,
  previewBulk as previewBulkEnrollmentRequests,
  uploadCsv,
} from '../trainerEnrollmentRequests/trainerEnrollmentRequest.controller.js';

import {
  create,
  getForEditing,
  getDashboardStats,
  getOne,
  list,
  listMine,
  listTeaching,
  listTrainers,
  remove,
  update,
  updateStatus,
} from './course.controller.js';

import {
  createCourseSession,
  getCourseClassActivity,
  getRoster,
  listSessions,
} from '../sessions/session.controller.js';

import {
  create as createAssessment,
  list as listAssessments,
} from '../assessments/assessment.controller.js';

export const courseRouter = Router();

// Course Admins author courses; the Super Admin (Forge Admin) can too, with
// the same editor and the same ownership rules (course.service).
const COURSE_AUTHORS = [Role.CourseAdmin, Role.ForgeAdmin];

// Any authenticated role can browse/read published courses (catalog use case,
// Phase 2) — only mutation and the "mine"/"teaching" listings are role-scoped.
courseRouter.get('/', authenticate, asyncHandler(list));
courseRouter.get('/mine', authenticate, authorize(...COURSE_AUTHORS), asyncHandler(listMine));
courseRouter.get('/dashboard-stats', authenticate, authorize(Role.CourseAdmin), asyncHandler(getDashboardStats));
courseRouter.get(
  '/trainers',
  authenticate,
  authorize(...COURSE_AUTHORS),
  asyncHandler(listTrainers)
);
courseRouter.get('/teaching', authenticate, authorize(Role.Trainer), asyncHandler(listTeaching));
courseRouter.get(
  '/class-activity',
  authenticate,
  authorize(Role.Trainer, Role.CourseAdmin, Role.ForgeAdmin),
  asyncHandler(getCourseClassActivity)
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
courseRouter.post(
  '/:id/enrollment-requests/bulk/preview',
  authenticate,
  authorize(Role.Trainer),
  uploadCsv,
  asyncHandler(previewBulkEnrollmentRequests)
);
courseRouter.post(
  '/:id/enrollment-requests/bulk/confirm',
  authenticate,
  authorize(Role.Trainer),
  asyncHandler(confirmBulkEnrollmentRequests)
);
courseRouter.get('/:id/sessions', authenticate, asyncHandler(listSessions));
courseRouter.post(
  '/:id/sessions',
  authenticate,
  authorize(Role.Trainer, Role.CourseAdmin),
  asyncHandler(createCourseSession)
);
// Trainer of the course or its owning course admin (checked in the service).
courseRouter.get(
  '/:id/roster',
  authenticate,
  authorize(Role.Trainer, ...COURSE_AUTHORS),
  asyncHandler(getRoster)
);
courseRouter.get('/:id/assessments', authenticate, asyncHandler(listAssessments));
courseRouter.post('/:id/assessments', authenticate, asyncHandler(createAssessment));
courseRouter.get(
  '/:id/manage',
  authenticate,
  authorize(...COURSE_AUTHORS),
  asyncHandler(getForEditing)
);
courseRouter.get('/:id', authenticate, asyncHandler(getOne));

courseRouter.post('/', authenticate, authorize(...COURSE_AUTHORS), asyncHandler(create));
courseRouter.patch('/:id', authenticate, authorize(...COURSE_AUTHORS), asyncHandler(update));
courseRouter.delete('/:id', authenticate, authorize(...COURSE_AUTHORS), asyncHandler(remove));
courseRouter.patch(
  '/:id/status',
  authenticate,
  authorize(...COURSE_AUTHORS),
  asyncHandler(updateStatus)
);
