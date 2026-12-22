import { Router } from 'express';
import { Role } from '@forge-loom/shared-types';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  createPerson,
  getAnalytics,
  listCourses,
  listPeople,
  listUsers,
  nationalStats,
  updatePerson,
  updateUserStatus,
} from './admin.controller.js';

export const adminRouter = Router();

adminRouter.get(
  '/national-stats',
  authenticate,
  authorize(Role.ForgeAdmin),
  asyncHandler(nationalStats)
);
adminRouter.get('/analytics', authenticate, authorize(Role.ForgeAdmin), asyncHandler(getAnalytics));
adminRouter.get('/users', authenticate, authorize(Role.ForgeAdmin), asyncHandler(listUsers));
adminRouter.patch(
  '/users/:id/status',
  authenticate,
  authorize(Role.ForgeAdmin),
  asyncHandler(updateUserStatus)
);

// Super Admin people directories (students / trainers / mentors / ...)
adminRouter.get('/people', authenticate, authorize(Role.ForgeAdmin), asyncHandler(listPeople));
adminRouter.post('/people', authenticate, authorize(Role.ForgeAdmin), asyncHandler(createPerson));
adminRouter.patch(
  '/people/:id',
  authenticate,
  authorize(Role.ForgeAdmin),
  asyncHandler(updatePerson)
);
// Every course on the platform, any owner.
adminRouter.get('/courses', authenticate, authorize(Role.ForgeAdmin), asyncHandler(listCourses));
