import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../../utils/ApiError.js';
import * as noticeService from './notice.service.js';
import { createNoticeSchema } from './notice.validation.js';

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, 'Not authenticated');
  return req.user;
}

function requireParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) throw new ApiError(400, `Missing required parameter: ${name}`);
  return value;
}

export async function colleges(req: Request, res: Response): Promise<void> {
  res.json({ colleges: await noticeService.listNoticeColleges(requireUser(req)) });
}

export async function mine(req: Request, res: Response): Promise<void> {
  res.json({ notices: await noticeService.listNotices(requireUser(req)) });
}

export async function one(req: Request, res: Response): Promise<void> {
  res.json({ notice: await noticeService.getNotice(requireUser(req), requireParam(req, 'id')) });
}

export async function publish(req: Request, res: Response): Promise<void> {
  const input = createNoticeSchema.parse({ ...req.body, idempotencyKey: req.get('Idempotency-Key') ?? req.body.idempotencyKey });
  const files = Array.isArray(req.files) ? req.files : [];
  const result = await noticeService.publishNotice(requireUser(req), input, files);
  res.status(result.created ? 201 : 200).json(result);
}

export async function attachmentDownloadUrl(req: Request, res: Response): Promise<void> {
  const result = await noticeService.getAttachmentDownloadUrl(
    requireUser(req),
    requireParam(req, 'id'),
    requireParam(req, 'attachmentId')
  );
  res.json(result);
}

export function uploadErrorHandler(error: unknown, _req: Request, _res: Response, next: NextFunction): void {
  if (error instanceof z.ZodError || error instanceof ApiError) {
    next(error);
    return;
  }
  if (error && typeof error === 'object' && 'code' in error && error.code === 'LIMIT_FILE_SIZE') {
    next(new ApiError(413, 'Attachments must be 10 MB or smaller'));
    return;
  }
  if (error && typeof error === 'object' && 'code' in error && error.code === 'LIMIT_FILE_COUNT') {
    next(new ApiError(400, 'Upload no more than five attachments at once'));
    return;
  }
  if (error && typeof error === 'object' && 'code' in error && error.code === 'LIMIT_UNEXPECTED_FILE') {
    next(new ApiError(400, 'Upload no more than five files using the attachments field'));
    return;
  }
  next(error);
}
