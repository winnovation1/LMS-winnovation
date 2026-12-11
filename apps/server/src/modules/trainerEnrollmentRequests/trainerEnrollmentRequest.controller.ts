import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer, { MulterError } from 'multer';
import { z } from 'zod';
import { ApiError } from '../../utils/ApiError.js';
import * as service from './trainerEnrollmentRequest.service.js';
import { MAX_ENROLLMENT_CSV_BYTES, parseEnrollmentCsv } from './enrollmentCsv.js';

const createSchema = z.object({
  studentId: z.string().min(1),
});

const decisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

const confirmBulkSchema = z.object({
  studentIds: z
    .array(z.string().min(1))
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Duplicate student IDs are not allowed',
    }),
});

const bulkApproveSchema = z.object({
  requestIds: z
    .array(z.string().min(1))
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Duplicate request IDs are not allowed',
    }),
});

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ENROLLMENT_CSV_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      callback(new ApiError(400, 'Only .csv files are accepted'));
      return;
    }
    callback(null, true);
  },
});

const uploadCsvFile: RequestHandler = csvUpload.single('file');

export function uploadCsv(req: Request, res: Response, next: NextFunction): void {
  uploadCsvFile(req, res, (error?: unknown) => {
    if (error instanceof MulterError) {
      const message =
        error.code === 'LIMIT_FILE_SIZE' ? 'CSV must be no larger than 2 MB' : 'CSV upload failed';
      next(new ApiError(400, message));
      return;
    }
    next(error);
  });
}

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, 'Not authenticated');
  return req.user;
}

function requireParam(req: Request, name: string) {
  const value = req.params[name];
  if (!value) throw new ApiError(400, `Missing parameter: ${name}`);
  return value;
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const { studentId } = createSchema.parse(req.body);

  const request = await service.createRequest(user.userId, requireParam(req, 'id'), studentId);
  await service.notifyCollegeAdmins(request.collegeId);

  res.status(201).json({ request });
}

export async function previewBulk(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  if (!req.file) {
    throw new ApiError(400, 'A CSV file is required');
  }

  let csvRows;
  try {
    csvRows = parseEnrollmentCsv(req.file.buffer);
  } catch (error) {
    throw new ApiError(400, error instanceof Error ? error.message : 'CSV could not be read');
  }

  const result = await service.previewBulkEnrollmentRequests(
    user.userId,
    requireParam(req, 'id'),
    csvRows
  );
  res.json(result);
}

export async function confirmBulk(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const { studentIds } = confirmBulkSchema.parse(req.body);
  const result = await service.confirmBulkEnrollmentRequests(
    user.userId,
    requireParam(req, 'id'),
    studentIds
  );
  if (user.collegeId) {
    await service.notifyCollegeAdmins(
      user.collegeId,
      result.summary.created + result.summary.reusedRejected
    );
  }
  res.status(201).json(result);
}

export async function listMine(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);

  if (!user.collegeId) {
    throw new ApiError(403, 'This account is not associated with a college');
  }

  const status = z
    .enum(['pending', 'approved', 'rejected', 'paid'])
    .optional()
    .parse(typeof req.query.status === 'string' && req.query.status !== 'all' ? req.query.status : undefined);
  const requests = await service.listCollegeRequests(user.collegeId, status);
  res.json({ requests });
}

export async function decide(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);

  if (!user.collegeId) {
    throw new ApiError(403, 'This account is not associated with a college');
  }

  const { decision } = decisionSchema.parse(req.body);

  const request = await service.decideRequest(
    user.collegeId,
    user.userId,
    requireParam(req, 'id'),
    decision
  );

  res.json({ request });
}

export async function bulkApprove(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  if (!user.collegeId) {
    throw new ApiError(403, 'This account is not associated with a college');
  }

  const { requestIds } = bulkApproveSchema.parse(req.body);
  const result = await service.bulkApproveRequests(user.collegeId, user.userId, requestIds);
  res.json(result);
}
export async function listEligibleStudents(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);

  const students = await service.listEligibleStudents(user.userId, requireParam(req, 'id'));

  res.json({ students });
}
export async function listStudents(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);

  const students = await service.listCollegeStudents(user.userId);

  res.json({ students });
}
