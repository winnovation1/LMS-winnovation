import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate } from '../../middleware/authenticate.js';
import { acceptInvitation, register, login, refresh, logout, me } from './auth.controller.js';

export const authRouter = Router();
const inviteSetupLimit = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false });

authRouter.post('/register', asyncHandler(register));
authRouter.post('/accept-student-invitation', inviteSetupLimit, asyncHandler(acceptInvitation));
authRouter.post('/login', asyncHandler(login));
authRouter.post('/refresh', asyncHandler(refresh));
authRouter.post('/logout', authenticate, asyncHandler(logout));
authRouter.get('/me', authenticate, asyncHandler(me));
