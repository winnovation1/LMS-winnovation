import type { Request, Response } from 'express';
import type { CertificateDownloadDto } from '@forge-loom/shared-types';
import { ApiError } from '../../utils/ApiError.js';
import { issueCertificateSchema } from './certificate.validation.js';
import * as certificateService from './certificate.service.js';
import { toCertificateDto } from './certificate.mapper.js';
import { listStudentCertificateStatus } from './certificateEligibility.js';

function requireUser(req: Request) {
  if (!req.user) {
    throw new ApiError(401, 'Not authenticated');
  }
  return req.user;
}

function requireParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) {
    throw new ApiError(400, `Missing required parameter: ${name}`);
  }
  return value;
}

export async function issue(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const input = issueCertificateSchema.parse(req.body);
  const certificate = await certificateService.issueCertificate(
    requireParam(req, 'id'),
    user,
    input
  );
  res.status(201).json({ certificate: toCertificateDto(certificate) });
}

export async function listMine(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const certificates = await certificateService.listMyCertificates(user.userId);
  res.json({ certificates: certificates.map(toCertificateDto) });
}

export async function listMyStatus(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const courses = await listStudentCertificateStatus(user.userId);
  res.json({ courses });
}

export async function download(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const link = await certificateService.getMyCertificateDownload(requireParam(req, 'id'), user.userId);
  const body: CertificateDownloadDto = { url: link.url, expiresAt: link.expiresAt.toISOString() };
  // A signed, expiring link: never cache it.
  res.set('Cache-Control', 'no-store').json(body);
}

export async function downloadFile(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const { buffer, filename } = await certificateService.getMyCertificateFile(
    requireParam(req, 'id'),
    user.userId
  );
  const encoded = encodeURIComponent(filename);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encoded}`,
    'Cache-Control': 'no-store',
  });
  res.send(buffer);
}

export async function verify(req: Request, res: Response): Promise<void> {
  const result = await certificateService.verifyCertificate(requireParam(req, 'token'));
  res.json({
    valid: result.valid,
    studentName: result.studentName,
    courseTitle: result.courseTitle,
    issuingBody: result.issuingBody,
    issuedAt: result.issuedAt?.toISOString(),
  });
}
