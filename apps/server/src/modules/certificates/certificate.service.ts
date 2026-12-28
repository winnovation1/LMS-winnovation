import type { UploadApiResponse } from 'cloudinary';
import { randomBytes } from 'node:crypto';
import { Prisma, type Certificate, type Enrollment } from '@prisma/client';
import { env } from '../../config/env.js';
import { cloudinary } from '../../config/cloudinary.js';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { canManageCourseContent, requireCourse } from '../courses/courseAccess.js';
import { createNotification } from '../notifications/notification.service.js';
import { generateCertificatePdf } from './certificatePdf.js';
import { evaluateEligibility } from './certificateEligibility.js';
import { loadCompletion, loadCompletions } from '../progress/courseCompletion.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import type { IssueCertificateInput } from './certificate.validation.js';
import {
  certificateVerifyUrl,
  resolveVerifyBaseUrl,
  VerifyUrlConfigError,
  type VerifyUrlSettings,
} from './verificationUrl.js';

const DEFAULT_ISSUING_BODY = 'Winnovation';
/** Signed download links stay valid this long; a fresh one is minted per request. */
export const DOWNLOAD_LINK_TTL_SECONDS = 60 * 60;

// Certificates are private *raw* Cloudinary assets. For raw assets the
// extension is part of the public ID itself ("certificates/<token>.pdf"), so
// it must not be passed again as a separate format.
const CLOUDINARY_ASSET = { resource_type: 'raw', type: 'private' } as const;

export const CERTIFICATE_ALREADY_ISSUED = 'CERTIFICATE_ALREADY_ISSUED';
export const CERTIFICATE_NOT_ELIGIBLE = 'CERTIFICATE_NOT_ELIGIBLE';

function alreadyIssued(): ApiError {
  return new ApiError(409, 'A certificate has already been issued for this enrollment.', {
    code: CERTIFICATE_ALREADY_ISSUED,
  });
}

export function verifyUrlSettings(): VerifyUrlSettings {
  return {
    nodeEnv: env.nodeEnv,
    configured: env.publicVerifyBaseUrl,
    // First CORS origin: CLIENT_ORIGIN may list several, comma-separated.
    developmentFallback: env.clientOrigin.split(',')[0]?.trim() ?? '',
  };
}

/**
 * The public verification link printed in a certificate's QR code, for its
 * existing token. Throws a 503 when no usable public URL is configured (in
 * production), so no PDF is ever rendered with an unreachable QR code.
 */
export function verifyUrlFor(token: string): string {
  try {
    return certificateVerifyUrl(resolveVerifyBaseUrl(verifyUrlSettings()).baseUrl, token);
  } catch (err) {
    if (!(err instanceof VerifyUrlConfigError)) throw err;
    console.error(`Certificate verification URL misconfigured: ${err.message}`);
    throw new ApiError(
      503,
      'Certificate verification links are not configured on this server. Please contact an administrator.'
    );
  }
}

function assertStorageConfigured(): void {
  if (!env.cloudinary.cloudName || !env.cloudinary.apiKey || !env.cloudinary.apiSecret) {
    // Deliberately vague to callers: which settings are missing is an
    // operator concern, logged server-side.
    console.error('Certificate storage is not configured (CLOUDINARY_* env vars missing).');
    throw new ApiError(503, 'Certificate storage is not configured. Please contact an administrator.');
  }
}

/**
 * Issues a certificate for an eligible enrollment (see certificateEligibility.ts). Allowed for the course's
 * assigned trainer and its owning course admin (the route also limits roles).
 *
 * Order of operations, and what happens when a step fails:
 *  1. Checks: auth first (so status isn't revealed to outsiders), then
 *     "already issued", then eligibility from stored progress.
 *  2. Render the PDF and upload it to Cloudinary under a fresh random key.
 *  3. In ONE database transaction: create the certificate row and mark the
 *     enrollment completed (only if it still grants access).
 *  4. If step 3 fails, delete the asset uploaded in step 2 (best effort).
 *     A Cloudinary upload and a Postgres transaction can't be made atomic
 *     together; the remaining gap is a crash between 2 and 3, which leaves an
 *     unreferenced PDF behind (harmless, private, never served).
 *  5. Notify the student; a notification failure doesn't undo the issuance.
 *
 * Two simultaneous requests for one enrollment both may upload; the unique
 * constraint on Certificate.enrollmentId lets exactly one row in, and the
 * loser cleans up its upload and gets a 409.
 */
export async function issueCertificate(
  enrollmentId: string,
  viewer: AuthenticatedUser,
  input: IssueCertificateInput
): Promise<Certificate> {
  return issueCertificateInternal(enrollmentId, viewer, input);
}

async function issueCertificateInternal(
  enrollmentId: string,
  viewer: AuthenticatedUser | undefined,
  input: IssueCertificateInput
): Promise<Certificate> {
  const enrollment = await prisma.enrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment) {
    throw new ApiError(404, 'Enrollment not found');
  }

  const course = await requireCourse(enrollment.courseId);
  if (viewer && !(await canManageCourseContent(course, viewer.userId))) {
    throw new ApiError(403, 'You do not have access to this course');
  }

  const existing = await prisma.certificate.findUnique({ where: { enrollmentId } });
  if (existing) {
    await repairCompletion(enrollment, existing);
    throw alreadyIssued();
  }

  // Eligibility comes from stored progress/attendance — never from the
  // client, and never from the click itself.
  const completion = await loadCompletion(course, enrollment.studentId);
  const eligibility = evaluateEligibility({
    deliveryMode: course.deliveryMode,
    enrollmentStatus: enrollment.status,
    hasCertificate: false,
    completion,
  });
  if (eligibility.status !== 'eligible') {
    throw new ApiError(400, eligibility.reasons.join(' '), {
      code: CERTIFICATE_NOT_ELIGIBLE,
      reasons: eligibility.reasons,
    });
  }

  assertStorageConfigured();

  const profile = await prisma.studentProfile.findUnique({
    where: { userId: enrollment.studentId },
  });
  if (!profile) {
    throw new ApiError(404, 'Student profile not found');
  }

  const issuingBody = input.issuingBody ?? DEFAULT_ISSUING_BODY;
  const token = randomBytes(24).toString('hex');
  const issuedAt = new Date();
  // Before anything is uploaded: refuse rather than print an unusable QR code.
  const verifyUrl = verifyUrlFor(token);

  const pdf = await generateCertificatePdf({
    studentName: profile.name,
    courseTitle: course.title,
    issuingBody,
    issuedAt,
    verifyUrl,
    reference: certificateReference(token),
  });
  const uploaded = await uploadCertificatePdf(`certificates/${token}.pdf`, pdf);

  let certificate: Certificate;
  try {
    certificate = await prisma.$transaction(async (tx) => {
      const created = await tx.certificate.create({
        data: {
          studentId: enrollment.studentId,
          courseId: course.id,
          enrollmentId: enrollment.id,
          courseTitle: course.title,
          issuingBody,
          token,
          pdfKey: uploaded.public_id,
          issuedAt,
        },
      });
      // Only if it still grants access: a refund (or anything else) that
      // landed since the checks above rolls the whole issuance back. Both
      // online and offline enrollments are normally already "completed" by
      // now (courseCompletion.ts records it when the last lesson finishes or
      // the attendance policy is met); this keeps that original completion
      // time, and only completes the enrollment here if that recording was
      // missed (it is best effort).
      const { count } = await tx.enrollment.updateMany({
        where: { id: enrollment.id, status: { in: ['active', 'completed'] } },
        data: { status: 'completed', completedAt: enrollment.completedAt ?? issuedAt },
      });
      if (count === 0) {
        throw new ApiError(409, 'This enrollment changed while the certificate was being issued. Please reload and try again.');
      }
      return created;
    });
  } catch (err) {
    await deleteCertificateAsset(uploaded.public_id);
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw alreadyIssued();
    }
    throw err;
  }

  try {
    await createNotification(
      enrollment.studentId,
      'certificate_issued',
      'Congratulations! Your Certificate Is Ready.',
      'You have reached the required course progress. Your certificate is now available to download.'
    );
  } catch (err) {
    console.error(`Certificate ${certificate.id} issued, but the student notification failed:`, err);
  }

  return certificate;
}

/** Called after persisted progress or attendance changes; unique enrollment constraint makes this idempotent. */
export async function issueEligibleCertificatesForProgress(
  courseId: string,
  studentIds?: string[]
): Promise<void> {
  const course = await prisma.course.findUnique({ where: { id: courseId }, include: { syllabus: true } });
  if (!course) return;
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId, status: { in: ['active', 'completed'] }, ...(studentIds && { studentId: { in: studentIds } }) },
    select: { id: true, studentId: true, status: true },
  });
  const completions = await loadCompletions(course, [...new Set(enrollments.map((item) => item.studentId))]);
  for (const enrollment of enrollments) {
    const completion = completions.get(enrollment.studentId);
    if (!completion) continue;
    const eligibility = evaluateEligibility({
      deliveryMode: course.deliveryMode,
      enrollmentStatus: enrollment.status,
      hasCertificate: false,
      completion,
    });
    if (eligibility.status !== 'eligible') continue;
    try {
      await issueCertificateInternal(enrollment.id, undefined, {});
    } catch (err) {
      // Duplicate races are expected; all other failures leave progress saved and can be retried on the next record change.
      if (!(err instanceof ApiError && err.statusCode === 409)) {
        console.error(`Automatic certificate issuance failed for enrollment ${enrollment.id}:`, err);
      }
    }
  }
}

/**
 * Older code created the certificate and completed the enrollment in two
 * separate writes; if the second failed, the enrollment stayed "active"
 * with a certificate attached. Finish that half-done step.
 */
async function repairCompletion(enrollment: Enrollment, certificate: Certificate): Promise<void> {
  if (enrollment.status !== 'active') return;
  await prisma.enrollment.updateMany({
    where: { id: enrollment.id, status: 'active' },
    data: { status: 'completed', completedAt: certificate.issuedAt },
  });
}

async function uploadCertificatePdf(
  publicId: string,
  pdf: Buffer,
  // Only the explicit regeneration replaces an existing file (and purges
  // cached copies); issuance and missing-file repair never overwrite.
  { overwrite = false }: { overwrite?: boolean } = {}
): Promise<UploadApiResponse> {
  return new Promise<UploadApiResponse>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        ...CLOUDINARY_ASSET,
        public_id: publicId,
        overwrite,
        ...(overwrite && { invalidate: true }),
      },
      (error, result) => {
        if (error) {
          reject(new ApiError(502, "The certificate file couldn't be stored. Please try again."));
          console.error('Cloudinary upload failed:', error);
          return;
        }
        if (!result) {
          reject(new ApiError(502, "The certificate file couldn't be stored. Please try again."));
          return;
        }
        resolve(result);
      }
    );
    uploadStream.end(pdf);
  });
}

/** Best effort: a failure here is logged, never surfaced over the original error. */
async function deleteCertificateAsset(publicId: string): Promise<void> {
  try {
    await cloudinary.uploader.destroy(publicId, { ...CLOUDINARY_ASSET, invalidate: true });
  } catch (err) {
    console.error(`Could not delete orphaned certificate asset ${publicId}:`, err);
  }
}

export async function listMyCertificates(studentId: string): Promise<Certificate[]> {
  return prisma.certificate.findMany({
    where: { studentId },
    orderBy: { issuedAt: 'desc' },
  });
}

export interface CertificateVerificationResult {
  valid: boolean;
  studentName?: string;
  courseTitle?: string;
  issuingBody?: string;
  issuedAt?: Date;
}

// Deliberately returns only non-sensitive confirmation data — this is the
// public, unauthenticated, rate-limited endpoint.
export async function verifyCertificate(
  token: string
): Promise<CertificateVerificationResult> {
  const certificate = await prisma.certificate.findUnique({ where: { token } });
  if (!certificate) {
    return { valid: false };
  }

  const profile = await prisma.studentProfile.findUnique({
    where: { userId: certificate.studentId },
  });

  return {
    valid: true,
    studentName: profile?.name ?? 'Unknown',
    courseTitle: certificate.courseTitle,
    issuingBody: certificate.issuingBody,
    issuedAt: certificate.issuedAt,
  };
}

/**
 * A short-lived signed link to the private PDF. Generated locally by the SDK
 * (no network call); it carries a signature and the public API key — never
 * the API secret.
 */
export function getCertificateDownloadUrl(
  certificate: Certificate,
  now: Date = new Date()
): { url: string; expiresAt: Date } {
  const expiresAtSeconds = Math.floor(now.getTime() / 1000) + DOWNLOAD_LINK_TTL_SECONDS;
  // Empty format: the SDK drops blank params, so the link names the asset by
  // its full public ID (which already ends in .pdf) rather than appending a
  // second extension.
  const url = cloudinary.utils.private_download_url(certificate.pdfKey, '', {
    ...CLOUDINARY_ASSET,
    expires_at: expiresAtSeconds,
    attachment: true,
  });
  return { url, expiresAt: new Date(expiresAtSeconds * 1000) };
}

/**
 * A fresh download link for one of the student's own certificates. If the
 * stored PDF has gone missing from Cloudinary, it is re-rendered from the
 * certificate record (same token, so the QR code still verifies) and
 * re-uploaded under the same key before the link is signed.
 */
export async function getMyCertificateDownload(
  certificateId: string,
  studentId: string
): Promise<{ url: string; expiresAt: Date }> {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  // Same answer for "doesn't exist" and "not yours": don't confirm other
  // students' certificate ids.
  if (!certificate || certificate.studentId !== studentId) {
    throw new ApiError(404, 'Certificate not found');
  }

  assertStorageConfigured();
  await ensureCertificateAsset(certificate);
  return getCertificateDownloadUrl(certificate);
}

function sanitizeFilenamePart(value: string): string {
  return value
    // Control characters are stripped on purpose: they are invalid in filenames.
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCertificateFilename(studentName: string, courseTitle: string): string {
  const student = sanitizeFilenamePart(studentName) || 'Student';
  const course = sanitizeFilenamePart(courseTitle) || 'Certificate';
  return `${student} - ${course}.pdf`;
}

export async function getMyCertificateFile(
  certificateId: string,
  studentId: string
): Promise<{ buffer: Buffer; filename: string }> {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  if (!certificate || certificate.studentId !== studentId) {
    throw new ApiError(404, 'Certificate not found');
  }

  assertStorageConfigured();
  await ensureCertificateAsset(certificate);
  const { url } = getCertificateDownloadUrl(certificate);

  const response = await fetch(url);
  if (!response.ok) {
    throw new ApiError(502, 'Could not fetch certificate PDF from storage');
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const profile = await prisma.studentProfile.findUnique({ where: { userId: studentId } });
  const filename = buildCertificateFilename(profile?.name ?? 'Student', certificate.courseTitle);
  return { buffer, filename };
}

async function ensureCertificateAsset(certificate: Certificate): Promise<void> {
  try {
    await cloudinary.api.resource(certificate.pdfKey, CLOUDINARY_ASSET);
    return;
  } catch (err) {
    if (cloudinaryHttpCode(err) !== 404) {
      // Rate limit, network, … — the asset most likely exists; hand out the
      // link rather than block the download on an admin-API hiccup.
      console.warn(`Could not check certificate asset ${certificate.pdfKey}:`, err);
      return;
    }
  }

  console.warn(`Certificate asset ${certificate.pdfKey} is missing; regenerating it.`);
  await uploadCertificatePdf(certificate.pdfKey, await renderStoredCertificate(certificate));
}

/** The PDF for an existing certificate record: same token, issue date, title and issuer. */
async function renderStoredCertificate(certificate: Certificate): Promise<Buffer> {
  const verifyUrl = verifyUrlFor(certificate.token);
  const profile = await prisma.studentProfile.findUnique({
    where: { userId: certificate.studentId },
  });
  return generateCertificatePdf({
    studentName: profile?.name ?? 'Student',
    courseTitle: certificate.courseTitle,
    issuingBody: certificate.issuingBody,
    issuedAt: certificate.issuedAt,
    verifyUrl,
    reference: certificateReference(certificate.token),
  });
}

export interface RegenerationResult {
  certificateId: string;
  pdfKey: string;
  verifyUrl: string;
  issuedAt: Date;
  /** false for a dry run: nothing was uploaded. */
  uploaded: boolean;
}

/**
 * EXPLICIT re-render of one existing certificate's PDF — e.g. after
 * PUBLIC_VERIFY_BASE_URL is configured, so its QR code stops pointing at
 * localhost. Run only on purpose (scripts/regenerateCertificatePdf.ts);
 * nothing calls this automatically.
 *
 * Keeps everything that identifies the certificate: the same record, token,
 * issue date, course title, issuer and storage key. It never creates,
 * deletes or updates a database row — it only replaces the stored file
 * (overwrite of the same Cloudinary key). `dryRun` (the default) renders
 * nothing to storage and just reports what would happen.
 */
export async function regenerateCertificatePdf(
  certificateId: string,
  options: { dryRun?: boolean } = {}
): Promise<RegenerationResult> {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  if (!certificate) {
    throw new ApiError(404, 'Certificate not found');
  }
  assertStorageConfigured();
  const verifyUrl = verifyUrlFor(certificate.token);
  const result = {
    certificateId: certificate.id,
    pdfKey: certificate.pdfKey,
    verifyUrl,
    issuedAt: certificate.issuedAt,
  };
  if (options.dryRun ?? true) {
    return { ...result, uploaded: false };
  }
  const pdf = await renderStoredCertificate(certificate);
  await uploadCertificatePdf(certificate.pdfKey, pdf, { overwrite: true });
  return { ...result, uploaded: true };
}

/**
 * A short, human-readable reference printed on the PDF, derived from the
 * certificate's existing token (no new identifier is stored): "FL-1A2B-3C4D-5E6F".
 */
export function certificateReference(token: string): string {
  const head = token.replace(/[^0-9a-z]/gi, '').slice(0, 12).toUpperCase();
  return `FL-${head.match(/.{1,4}/g)?.join('-') ?? head}`;
}

function cloudinaryHttpCode(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const direct = (err as { http_code?: unknown }).http_code;
  if (typeof direct === 'number') return direct;
  const nested = (err as { error?: { http_code?: unknown } }).error?.http_code;
  return typeof nested === 'number' ? nested : undefined;
}
