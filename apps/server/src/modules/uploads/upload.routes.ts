import express, { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { Role } from '@forge-loom/shared-types';
import type { UploadedFileDto } from '@forge-loom/shared-types';
import type { UploadApiResponse } from 'cloudinary';
import { cloudinary } from '../../config/cloudinary.js';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';

/**
 * Class-content file uploads (assignment PDFs, slides, notes, student
 * submissions and Test Panel question images). The browser sends the file
 * base64-encoded in JSON; the server stores it in Cloudinary and returns its
 * URL, which the caller saves on the related record. Mounted before the app-wide JSON parser so it can accept
 * bodies larger than that parser's 100 KB default.
 */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const ALLOWED_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'csv', 'txt', 'md',
  'zip', 'png', 'jpg', 'jpeg', 'webp', 'ipynb', 'py', 'js', 'ts', 'java', 'c', 'cpp',
];

const uploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  dataBase64: z.string().min(1),
  folder: z.enum(['class-resources', 'assessments', 'submissions', 'test-panel']).default('class-resources'),
});

function safeBaseName(fileName: string): { base: string; ext: string } {
  const dot = fileName.lastIndexOf('.');
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : '';
  const base = (dot > 0 ? fileName.slice(0, dot) : fileName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'file';
  return { base, ext };
}

async function upload(req: Request, res: Response): Promise<void> {
  if (!env.cloudinary.cloudName || !env.cloudinary.apiKey || !env.cloudinary.apiSecret) {
    console.error('File storage is not configured (CLOUDINARY_* env vars missing).');
    throw new ApiError(503, 'File uploads are not configured on this server. Paste a link instead.');
  }

  const input = uploadSchema.parse(req.body);
  if (input.folder === 'test-panel' && req.user?.role !== Role.Mentor && req.user?.role !== Role.CourseAdmin) {
    throw new ApiError(403, 'Only Mentors and Course Admins can upload Test Panel question images.');
  }
  const { base, ext } = safeBaseName(input.fileName);
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    throw new ApiError(400, `.${ext || '?'} files are not allowed. Upload a PDF, document, slide deck, sheet, image or zip.`);
  }
  if (input.folder === 'test-panel' && !['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    throw new ApiError(400, 'Test Panel attachments must be PNG, JPG or WEBP images.');
  }

  const buffer = Buffer.from(input.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (buffer.length === 0) throw new ApiError(400, 'The file is empty');
  if (buffer.length > MAX_UPLOAD_BYTES) throw new ApiError(413, 'Files must be 10 MB or smaller');

  const publicId = `forge-loom/${input.folder}/${Date.now()}-${base}.${ext}`;
  const result = await new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: input.folder === 'test-panel' ? 'image' : 'raw', type: 'upload', public_id: publicId, overwrite: false },
      (error, uploaded) => {
        if (error || !uploaded) {
          console.error('Cloudinary upload failed:', error);
          reject(new ApiError(502, "The file couldn't be stored. Please try again."));
          return;
        }
        resolve(uploaded);
      }
    );
    stream.end(buffer);
  });

  const dto: UploadedFileDto = {
    url: result.secure_url,
    fileName: input.fileName,
    bytes: buffer.length,
  };
  res.status(201).json({ file: dto });
}

export const uploadRouter = Router();

uploadRouter.post(
  '/',
  // base64 inflates by ~4/3, plus JSON overhead.
  express.json({ limit: '15mb' }),
  authenticate,
  authorize(Role.Trainer, Role.Mentor, Role.CourseAdmin, Role.ForgeAdmin, Role.Student, Role.CollegeAdmin),
  asyncHandler(upload)
);
