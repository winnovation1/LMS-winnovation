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
  remove,
  removeMember,
  update,
} from './cohort.controller.js';

// Batches are stored as cohorts. Super Admin (Forge Admin) owns their
// lifecycle; every other role reads only the batches it is part of (scoping
// lives in cohort.service#visibleCohortsWhere). Students can be added by the
// Super Admin or the batch trainer; College Admins only read batches.
export const cohortRouter = Router();

const READERS = [
  Role.ForgeAdmin,
  Role.CollegeAdmin,
  Role.Trainer,
  Role.Mentor,
  Role.CourseAdmin,
  Role.Student,
];
const MEMBER_MANAGERS = [Role.ForgeAdmin, Role.Trainer];

cohortRouter.post('/', authenticate, authorize(Role.ForgeAdmin), asyncHandler(create));
cohortRouter.get('/', authenticate, authorize(...READERS), asyncHandler(list));
cohortRouter.get('/:id', authenticate, authorize(...READERS), asyncHandler(getOne));
cohortRouter.patch('/:id', authenticate, authorize(Role.ForgeAdmin), asyncHandler(update));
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
