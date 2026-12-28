import { Router } from 'express';
import { Role } from '@forge-loom/shared-types';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  addMembers,
  assignMentor,
  advancePhase,
  create,
  getOne,
  importMembers,
  list,
  listMentorCandidates,
  options,
  remove,
  removeMember,
  update,
} from './cohort.controller.js';

// Batches are stored as cohorts. Course Admin mutations are additionally
// constrained to courses owned by that admin in cohort.service.
export const cohortRouter = Router();

const READERS = [
  Role.ForgeAdmin,
  Role.CollegeAdmin,
  Role.Trainer,
  Role.Mentor,
  Role.CourseAdmin,
  Role.Student,
];
const BATCH_MANAGERS = [Role.ForgeAdmin, Role.CourseAdmin];
const MEMBER_MANAGERS = [Role.ForgeAdmin, Role.CourseAdmin];

cohortRouter.get('/options', authenticate, authorize(Role.CourseAdmin), asyncHandler(options));
cohortRouter.post('/', authenticate, authorize(...BATCH_MANAGERS), asyncHandler(create));
cohortRouter.get('/', authenticate, authorize(...READERS), asyncHandler(list));
cohortRouter.get('/:id', authenticate, authorize(...READERS), asyncHandler(getOne));
cohortRouter.get(
  '/:id/mentor-candidates',
  authenticate,
  authorize(Role.ForgeAdmin, Role.CourseAdmin),
  asyncHandler(listMentorCandidates)
);
cohortRouter.patch(
  '/:id/mentor',
  authenticate,
  authorize(Role.ForgeAdmin, Role.CourseAdmin),
  asyncHandler(assignMentor)
);
cohortRouter.patch('/:id', authenticate, authorize(...BATCH_MANAGERS), asyncHandler(update));
cohortRouter.delete('/:id', authenticate, authorize(Role.ForgeAdmin), asyncHandler(remove));
cohortRouter.patch(
  '/:id/phase',
  authenticate,
  authorize(Role.ForgeAdmin),
  asyncHandler(advancePhase)
);
cohortRouter.post(
  '/:id/members',
  authenticate,
  authorize(...MEMBER_MANAGERS),
  asyncHandler(addMembers)
);
cohortRouter.post(
  '/:id/members/import',
  authenticate,
  authorize(...MEMBER_MANAGERS),
  asyncHandler(importMembers)
);
cohortRouter.delete(
  '/:id/members/:studentId',
  authenticate,
  authorize(...MEMBER_MANAGERS),
  asyncHandler(removeMember)
);
