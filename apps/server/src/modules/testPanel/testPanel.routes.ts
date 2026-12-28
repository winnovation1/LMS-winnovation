import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { Role } from '@forge-loom/shared-types';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { NextFunction, Request, Response } from 'express';
import {
  acceptPublicInvitation,
  createInvitation,
  createInternalAssignment,
  createQuestionsBulk,
  createTest,
  deleteQuestion,
  deleteTest,
  getMyInternalAssignments,
  getInternalAttempt,
  getPublicInvitation,
  generateAIQuestions,
  getTest,
  listAssignments,
  listInternalAssignments,
  listTests,
  saveInternalAnswer,
  startInternalAttempt,
  submitInternalAttempt,
  publishTest,
  resendInvitation,
  revokeInvitation,
  summary,
  startPublicAttempt,
  getPublicAttempt,
  savePublicAnswer,
  submitPublicAttempt,
  unpublishTest,
  updateQuestion,
  updateTest,
} from './testPanel.controller.js';

export const testPanelRouter = Router();

// Public token routes are deliberately mounted before the management auth guard.
// The invitation token is 256-bit random data and is stored only as a SHA-256 hash.
const noStoreInvitationResponse = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, private');
  next();
};

const publicInvitationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
});
const aiQuestionGenerationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'AI question-generation limit reached. Please try again later.' },
});
testPanelRouter.get('/public/invitations/:token', noStoreInvitationResponse, publicInvitationLimiter, asyncHandler(getPublicInvitation));
testPanelRouter.post('/public/invitations/:token/accept', noStoreInvitationResponse, publicInvitationLimiter, asyncHandler(acceptPublicInvitation));
testPanelRouter.post('/public/invitations/:token/attempt', noStoreInvitationResponse, publicInvitationLimiter, asyncHandler(startPublicAttempt));
testPanelRouter.get('/public/invitations/:token/attempt', noStoreInvitationResponse, publicInvitationLimiter, asyncHandler(getPublicAttempt));
testPanelRouter.put('/public/invitations/:token/attempt/answers/:questionId', noStoreInvitationResponse, publicInvitationLimiter, asyncHandler(savePublicAnswer));
testPanelRouter.post('/public/invitations/:token/attempt/submit', noStoreInvitationResponse, publicInvitationLimiter, asyncHandler(submitPublicAttempt));

// Authenticated student routes for internal batch-assigned tests.
testPanelRouter.get(
  '/my/internal-assignments',
  authenticate,
  authorize(Role.Student),
  asyncHandler(getMyInternalAssignments),
);

testPanelRouter.post(
  '/my/internal-assignments/:assignmentId/attempt',
  authenticate,
  authorize(Role.Student),
  asyncHandler(startInternalAttempt),
);

testPanelRouter.get(
  '/my/internal-assignments/:assignmentId/attempt',
  authenticate,
  authorize(Role.Student),
  asyncHandler(getInternalAttempt),
);

testPanelRouter.put(
  '/my/internal-assignments/:assignmentId/attempt/answers/:questionId',
  authenticate,
  authorize(Role.Student),
  asyncHandler(saveInternalAnswer),
);

testPanelRouter.post(
  '/my/internal-assignments/:assignmentId/attempt/submit',
  authenticate,
  authorize(Role.Student),
  asyncHandler(submitInternalAttempt),
);


// Management endpoints are available only to Trainers.
testPanelRouter.use(authenticate, authorize(Role.Trainer));
testPanelRouter.get('/summary', asyncHandler(summary));
testPanelRouter.get('/tests', asyncHandler(listTests));
testPanelRouter.post('/tests', asyncHandler(createTest));
testPanelRouter.get('/tests/:testId', asyncHandler(getTest));
testPanelRouter.patch('/tests/:testId', asyncHandler(updateTest));
testPanelRouter.delete('/tests/:testId', asyncHandler(deleteTest));
testPanelRouter.post('/tests/:testId/publish', asyncHandler(publishTest));
testPanelRouter.post('/tests/:testId/unpublish', asyncHandler(unpublishTest));
testPanelRouter.post('/tests/:testId/questions/bulk', asyncHandler(createQuestionsBulk));
testPanelRouter.post('/tests/:testId/questions/generate', aiQuestionGenerationLimiter, asyncHandler(generateAIQuestions));
testPanelRouter.patch('/tests/:testId/questions/:questionId', asyncHandler(updateQuestion));
testPanelRouter.delete('/tests/:testId/questions/:questionId', asyncHandler(deleteQuestion));
testPanelRouter.get('/assignments', asyncHandler(listAssignments));
testPanelRouter.post('/assignments', asyncHandler(createInvitation));
// Internal batch assignments
testPanelRouter.get(
  '/internal-assignments',
  asyncHandler(listInternalAssignments),
);

testPanelRouter.post(
  '/internal-assignments',
  asyncHandler(createInternalAssignment),
);
testPanelRouter.post('/assignments/:assignmentId/resend', asyncHandler(resendInvitation));
testPanelRouter.post('/assignments/:assignmentId/revoke', asyncHandler(revokeInvitation));
