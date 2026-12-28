import { Router } from 'express';
import { Role } from '@forge-loom/shared-types';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  createClassQuiz,
  grade,
  listManaged,
  listMine,
  listSubmissions,
  remove,
  submit,
  update,
} from './assessment.controller.js';

// Course-scoped create/list stay under /api/courses/:id/assessments.
export const assessmentRouter = Router();

const MANAGERS = [Role.Trainer, Role.CourseAdmin, Role.ForgeAdmin];

assessmentRouter.get('/managed', authenticate, authorize(...MANAGERS), asyncHandler(listManaged));
assessmentRouter.get('/mine', authenticate, authorize(Role.Student), asyncHandler(listMine));
assessmentRouter.post(
  '/sessions/:sessionId/daily-quiz',
  authenticate,
  authorize(...MANAGERS),
  asyncHandler(createClassQuiz)
);
assessmentRouter.patch('/:id', authenticate, authorize(...MANAGERS), asyncHandler(update));
assessmentRouter.delete('/:id', authenticate, authorize(...MANAGERS), asyncHandler(remove));
assessmentRouter.get(
  '/:id/submissions',
  authenticate,
  authorize(...MANAGERS),
  asyncHandler(listSubmissions)
);
assessmentRouter.post(
  '/:id/submissions',
  authenticate,
  authorize(Role.Student),
  asyncHandler(submit)
);
assessmentRouter.patch(
  '/:id/submissions/:submissionId',
  authenticate,
  authorize(...MANAGERS),
  asyncHandler(grade)
);
