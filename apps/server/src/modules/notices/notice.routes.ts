import multer from 'multer';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { Role } from '@forge-loom/shared-types';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { attachmentDownloadUrl, colleges, mine, one, publish, uploadErrorHandler } from './notice.controller.js';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 5 },
}).array('attachments', 5);

function parseAttachments(req: Request, res: Response, next: NextFunction): void {
  attachmentUpload(req, res, (error) => {
    if (error) {
      uploadErrorHandler(error, req, res, next);
      return;
    }
    next();
  });
}

const READERS = [Role.Trainer, Role.Student, Role.CollegeAdmin, Role.ForgeAdmin];
export const noticeRouter = Router();

noticeRouter.get('/colleges', authenticate, authorize(Role.Trainer), asyncHandler(colleges));
noticeRouter.get('/mine', authenticate, authorize(...READERS), asyncHandler(mine));
noticeRouter.post('/', authenticate, authorize(Role.Trainer), parseAttachments, asyncHandler(publish));
noticeRouter.get(
  '/:id/attachments/:attachmentId/download-url',
  authenticate,
  authorize(...READERS),
  asyncHandler(attachmentDownloadUrl)
);
noticeRouter.get('/:id', authenticate, authorize(...READERS), asyncHandler(one));
