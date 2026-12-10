import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

// No database, no Cloudinary network calls. Upload/destroy/admin-API are
// mocks; URL signing uses the real SDK (pure local computation) configured
// with dummy credentials so the generated link format is the SDK's own.
const db = vi.hoisted(() => ({
  $transaction: vi.fn(),
  enrollment: { findUnique: vi.fn(), updateMany: vi.fn() },
  certificate: { findUnique: vi.fn(), create: vi.fn() },
  studentProfile: { findUnique: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const storage = vi.hoisted(() => ({
  configured: true,
  uploads: [] as { options: Record<string, unknown>; bytes: number }[],
  uploadError: null as Error | null,
  destroy: vi.fn(),
  resource: vi.fn(),
}));

// Mutable so a test can simulate production / a missing verification URL.
const urls = vi.hoisted(() => ({
  nodeEnv: 'test',
  publicVerifyBaseUrl: 'https://lms.example',
  clientOrigin: 'http://localhost:5173',
}));

vi.mock('../../config/env.js', () => ({
  env: {
    get nodeEnv() {
      return urls.nodeEnv;
    },
    get publicVerifyBaseUrl() {
      return urls.publicVerifyBaseUrl;
    },
    get clientOrigin() {
      return urls.clientOrigin;
    },
    get cloudinary() {
      return storage.configured
        ? { cloudName: 'demo', apiKey: 'public-key', apiSecret: 'super-secret' }
        : { cloudName: '', apiKey: '', apiSecret: '' };
    },
  },
}));

vi.mock('../../config/cloudinary.js', async () => {
  const { v2 } = await import('cloudinary');
  v2.config({
    cloud_name: 'demo',
    api_key: 'public-key',
    api_secret: 'super-secret',
    secure: true,
  });
  return {
    cloudinary: {
      utils: v2.utils,
      api: { resource: storage.resource },
      uploader: {
        destroy: storage.destroy,
        upload_stream: (
          options: Record<string, unknown>,
          callback: (e: unknown, r?: unknown) => void
        ) => ({
          end: (buffer: Buffer) => {
            if (storage.uploadError) return callback(storage.uploadError);
            storage.uploads.push({ options, bytes: buffer.length });
            callback(null, { public_id: options.public_id });
          },
        }),
      },
    },
  };
});

const access = vi.hoisted(() => ({ requireCourse: vi.fn(), canManageCourseContent: vi.fn() }));
vi.mock('../courses/courseAccess.js', () => access);

const notifications = vi.hoisted(() => ({ createNotification: vi.fn() }));
vi.mock('../notifications/notification.service.js', () => notifications);

// Completion is computed from stored progress; here each test sets it.
const completion = vi.hoisted(() => ({ loadCompletion: vi.fn() }));
vi.mock('../progress/courseCompletion.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../progress/courseCompletion.js')>()),
  loadCompletion: completion.loadCompletion,
}));

vi.mock('./certificatePdf.js', () => ({
  generateCertificatePdf: vi.fn(async () => Buffer.from('%PDF-fake')),
}));

const service = await import('./certificate.service.js');
const { issueCertificate, getMyCertificateDownload, getCertificateDownloadUrl } = service;

const TRAINER = { userId: 'trainer-1', role: 'trainer' } as never;
const ACTIVE = {
  id: 'enr-1',
  studentId: 'student-1',
  courseId: 'course-1',
  status: 'active',
  completedAt: null,
};
const ONLINE_COURSE = {
  id: 'course-1',
  title: 'Course',
  deliveryMode: 'online',
  syllabus: [{ dayNumber: 1 }, { dayNumber: 2 }],
};
const ALL_DONE = { modulesCompleted: 2, modulesTotal: 2, percent: 100, isComplete: true };
const CERT = {
  id: 'cert-1',
  studentId: 'student-1',
  courseId: 'course-1',
  enrollmentId: 'enr-1',
  courseTitle: 'Course',
  issuingBody: 'Winnovation',
  token: 'tok123',
  pdfKey: 'certificates/tok123.pdf',
  issuedAt: new Date('2026-12-01T00:00:00Z'),
};

beforeEach(() => {
  vi.resetAllMocks();
  storage.configured = true;
  storage.uploads = [];
  storage.uploadError = null;
  urls.nodeEnv = 'test';
  urls.publicVerifyBaseUrl = 'https://lms.example';
  urls.clientOrigin = 'http://localhost:5173';
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
  db.enrollment.findUnique.mockResolvedValue(ACTIVE);
  db.enrollment.updateMany.mockResolvedValue({ count: 1 });
  db.certificate.findUnique.mockResolvedValue(null);
  db.certificate.create.mockImplementation(async ({ data }) => ({ id: 'cert-new', ...data }));
  db.studentProfile.findUnique.mockResolvedValue({ name: 'Asha' });
  access.requireCourse.mockResolvedValue(ONLINE_COURSE);
  completion.loadCompletion.mockResolvedValue(ALL_DONE);
  access.canManageCourseContent.mockResolvedValue(true);
});

describe('issueCertificate', () => {
  it('uploads a private raw PDF, then creates the row and completes the enrollment in one transaction', async () => {
    const certificate = await issueCertificate('enr-1', TRAINER, {});

    expect(storage.uploads).toHaveLength(1);
    expect(storage.uploads[0]!.options).toMatchObject({
      resource_type: 'raw',
      type: 'private',
      overwrite: false,
    });
    expect(storage.uploads[0]!.options.public_id).toMatch(/^certificates\/[0-9a-f]{48}\.pdf$/);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.enrollment.updateMany).toHaveBeenCalledWith({
      where: { id: 'enr-1', status: { in: ['active', 'completed'] } },
      data: expect.objectContaining({ status: 'completed' }),
    });
    expect(certificate.pdfKey).toBe(storage.uploads[0]!.options.public_id);
    expect(notifications.createNotification).toHaveBeenCalled();
  });

  it('refuses users who do not teach or own the course, before revealing anything else', async () => {
    access.canManageCourseContent.mockResolvedValue(false);
    db.enrollment.findUnique.mockResolvedValue({ ...ACTIVE, status: 'pending_payment' });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 403 });
    expect(storage.uploads).toHaveLength(0);
  });

  it('returns a 409 with a code when a certificate already exists, without uploading', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    db.enrollment.findUnique.mockResolvedValue({ ...ACTIVE, status: 'completed' });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({
      statusCode: 409,
      details: { code: service.CERTIFICATE_ALREADY_ISSUED },
    });
    expect(storage.uploads).toHaveLength(0);
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('repairs a legacy half-issued certificate (row exists, enrollment still active)', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 409 });
    expect(db.enrollment.updateMany).toHaveBeenCalledWith({
      where: { id: 'enr-1', status: 'active' },
      data: { status: 'completed', completedAt: CERT.issuedAt },
    });
  });

  it('loses a concurrent race cleanly: unique violation → its upload is deleted and a 409 returned', async () => {
    db.certificate.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      })
    );
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 409 });
    expect(storage.destroy).toHaveBeenCalledWith(storage.uploads[0]!.options.public_id, {
      resource_type: 'raw',
      type: 'private',
      invalidate: true,
    });
  });

  it('rolls back and deletes the upload if the enrollment changed mid-issuance', async () => {
    db.enrollment.updateMany.mockResolvedValue({ count: 0 });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 409 });
    expect(storage.destroy).toHaveBeenCalledTimes(1);
  });

  it('deletes the upload on an unexpected database failure and rethrows it', async () => {
    db.certificate.create.mockRejectedValue(new Error('connection reset'));
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toThrow('connection reset');
    expect(storage.destroy).toHaveBeenCalledTimes(1);
  });

  it('keeps the original error when cleanup itself fails', async () => {
    db.certificate.create.mockRejectedValue(new Error('connection reset'));
    storage.destroy.mockRejectedValue(new Error('cloudinary down'));
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toThrow('connection reset');
  });

  it('writes nothing to the database when the upload fails', async () => {
    storage.uploadError = new Error('upload failed');
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 502 });
    expect(db.certificate.create).not.toHaveBeenCalled();
  });

  it('still succeeds if the student notification fails', async () => {
    notifications.createNotification.mockRejectedValue(new Error('notify failed'));
    await expect(issueCertificate('enr-1', TRAINER, {})).resolves.toMatchObject({ id: 'cert-new' });
  });

  it('fails fast with 503 when storage is not configured, before rendering anything', async () => {
    storage.configured = false;
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 503 });
    expect(storage.uploads).toHaveLength(0);
  });

  it('explains a pending payment instead of a raw status', async () => {
    db.enrollment.findUnique.mockResolvedValue({ ...ACTIVE, status: 'pending_payment' });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('payment'),
    });
  });
});

describe('issueCertificate eligibility gate', () => {
  it('refuses an online student who has not finished every lesson, with the reason, before uploading', async () => {
    completion.loadCompletion.mockResolvedValue({
      modulesCompleted: 1,
      modulesTotal: 2,
      percent: 50,
      isComplete: false,
    });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('1 of 2 lessons'),
      details: { code: service.CERTIFICATE_NOT_ELIGIBLE },
    });
    expect(storage.uploads).toHaveLength(0);
    expect(db.certificate.create).not.toHaveBeenCalled();
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("computes completion for the enrollment's own student — nothing from the request is trusted", async () => {
    await issueCertificate('enr-1', TRAINER, {});
    expect(completion.loadCompletion).toHaveBeenCalledWith(ONLINE_COURSE, 'student-1');
  });

  it('issues for an enrollment already completed through progress, keeping its completion time', async () => {
    const completedAt = new Date('2026-11-30T09:00:00Z');
    db.enrollment.findUnique.mockResolvedValue({ ...ACTIVE, status: 'completed', completedAt });
    await expect(issueCertificate('enr-1', TRAINER, {})).resolves.toMatchObject({ id: 'cert-new' });
    expect(db.enrollment.updateMany).toHaveBeenCalledWith({
      where: { id: 'enr-1', status: { in: ['active', 'completed'] } },
      data: { status: 'completed', completedAt },
    });
  });

  it('refuses a refunded enrollment', async () => {
    db.enrollment.findUnique.mockResolvedValue({ ...ACTIVE, status: 'refunded' });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('refunded'),
    });
    expect(storage.uploads).toHaveLength(0);
  });

  it('refuses a course with no lessons', async () => {
    completion.loadCompletion.mockResolvedValue({
      modulesCompleted: 0,
      modulesTotal: 0,
      percent: 0,
      isComplete: false,
    });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 400 });
  });

  it('offline: refuses below the attendance policy, with the reason, before uploading', async () => {
    access.requireCourse.mockResolvedValue({ ...ONLINE_COURSE, deliveryMode: 'offline' });
    completion.loadCompletion.mockResolvedValue({
      modulesCompleted: 3,
      modulesTotal: 5,
      percent: 60,
      isComplete: false,
      attendance: { attended: 3, held: 5, remaining: 0, percent: 60, meetsThreshold: false },
    });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('at least 80%'),
    });
    expect(storage.uploads).toHaveLength(0);
  });

  it('offline: issues once the attendance policy is met', async () => {
    access.requireCourse.mockResolvedValue({ ...ONLINE_COURSE, deliveryMode: 'offline' });
    completion.loadCompletion.mockResolvedValue({
      modulesCompleted: 4,
      modulesTotal: 5,
      percent: 80,
      isComplete: true,
      attendance: { attended: 4, held: 5, remaining: 0, percent: 80, meetsThreshold: true },
    });
    await expect(issueCertificate('enr-1', TRAINER, {})).resolves.toMatchObject({ id: 'cert-new' });
  });

  it('still reports "already issued" (not "ineligible") for a duplicate, without recomputing', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    db.enrollment.findUnique.mockResolvedValue({ ...ACTIVE, status: 'completed' });
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 409 });
    expect(completion.loadCompletion).not.toHaveBeenCalled();
  });
});

describe('download links', () => {
  it('names the raw asset by its full public id, without a second .pdf, and never includes the secret', () => {
    const now = new Date('2026-12-06T10:00:00Z');
    const { url, expiresAt } = getCertificateDownloadUrl(CERT as never, now);
    const parsed = new URL(url);

    expect(parsed.pathname).toBe('/v1_1/demo/raw/download');
    expect(parsed.searchParams.get('public_id')).toBe('certificates/tok123.pdf');
    expect(parsed.searchParams.has('format')).toBe(false);
    expect(parsed.searchParams.get('type')).toBe('private');
    expect(parsed.searchParams.get('attachment')).toBe('true');
    expect(url).not.toContain('pdf.pdf');
    expect(url).not.toContain('super-secret');
    expect(expiresAt.getTime() - now.getTime()).toBe(service.DOWNLOAD_LINK_TTL_SECONDS * 1000);
  });

  it("does not reveal or sign another student's certificate", async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    await expect(getMyCertificateDownload('cert-1', 'student-2')).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(storage.resource).not.toHaveBeenCalled();
  });

  it('signs a fresh link for the owner when the asset exists', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    storage.resource.mockResolvedValue({ public_id: CERT.pdfKey });
    const link = await getMyCertificateDownload('cert-1', 'student-1');
    expect(new URL(link.url).searchParams.get('public_id')).toBe(CERT.pdfKey);
    expect(storage.uploads).toHaveLength(0);
  });

  it('regenerates a missing asset under the same key, keeping the original token', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    storage.resource.mockRejectedValue({
      error: { message: 'Resource not found', http_code: 404 },
    });
    await getMyCertificateDownload('cert-1', 'student-1');
    expect(storage.uploads).toHaveLength(1);
    expect(storage.uploads[0]!.options.public_id).toBe(CERT.pdfKey);
    const { generateCertificatePdf } = await import('./certificatePdf.js');
    expect(generateCertificatePdf).toHaveBeenCalledWith(
      expect.objectContaining({
        verifyUrl: 'https://lms.example/verify/tok123',
        issuedAt: CERT.issuedAt,
      })
    );
  });

  it('does not regenerate on a non-404 admin API error (e.g. rate limit)', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    storage.resource.mockRejectedValue({ error: { message: 'Rate limited', http_code: 420 } });
    await expect(getMyCertificateDownload('cert-1', 'student-1')).resolves.toHaveProperty('url');
    expect(storage.uploads).toHaveLength(0);
  });
});

describe('verification links on certificates', () => {
  it('prints the configured public verification URL with the certificate token into the PDF', async () => {
    await issueCertificate('enr-1', TRAINER, {});
    const { generateCertificatePdf } = await import('./certificatePdf.js');
    const params = vi.mocked(generateCertificatePdf).mock.calls[0]![0];
    const token = String(storage.uploads[0]!.options.public_id).slice('certificates/'.length, -4);
    expect(params.verifyUrl).toBe(`https://lms.example/verify/${token}`);
    expect(params.reference).toBe(service.certificateReference(token));
  });

  it('production without PUBLIC_VERIFY_BASE_URL: 503 before rendering, uploading or writing', async () => {
    urls.nodeEnv = 'production';
    urls.publicVerifyBaseUrl = '';
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({
      statusCode: 503,
      message: expect.stringContaining('not configured'),
    });
    const { generateCertificatePdf } = await import('./certificatePdf.js');
    expect(generateCertificatePdf).not.toHaveBeenCalled();
    expect(storage.uploads).toHaveLength(0);
    expect(db.certificate.create).not.toHaveBeenCalled();
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('production with a localhost URL is refused the same way (never a QR code phones cannot open)', async () => {
    urls.nodeEnv = 'production';
    urls.publicVerifyBaseUrl = 'http://localhost:5173';
    await expect(issueCertificate('enr-1', TRAINER, {})).rejects.toMatchObject({ statusCode: 503 });
    expect(storage.uploads).toHaveLength(0);
  });

  it('the 503 message does not leak configuration details or secrets', async () => {
    urls.nodeEnv = 'production';
    urls.publicVerifyBaseUrl = '';
    const err = await issueCertificate('enr-1', TRAINER, {}).catch((e: unknown) => e);
    expect(String((err as Error).message)).not.toMatch(/PUBLIC_VERIFY_BASE_URL|secret|localhost/);
  });

  it('downloads of existing certificates keep working while the URL is misconfigured (asset present)', async () => {
    urls.nodeEnv = 'production';
    urls.publicVerifyBaseUrl = '';
    db.certificate.findUnique.mockResolvedValue(CERT);
    storage.resource.mockResolvedValue({ public_id: CERT.pdfKey });
    await expect(getMyCertificateDownload('cert-1', 'student-1')).resolves.toHaveProperty('url');
  });

  it('development without a configured URL falls back to the first CLIENT_ORIGIN', async () => {
    urls.nodeEnv = 'development';
    urls.publicVerifyBaseUrl = '';
    urls.clientOrigin = 'http://localhost:5173, http://192.168.1.20:5173';
    expect(service.verifyUrlFor('tok123')).toBe('http://localhost:5173/verify/tok123');
  });

  it('derives a short readable reference from the existing token', () => {
    expect(service.certificateReference('a3f9c21b7e4d5f60812a9bc3d4e5f607')).toBe(
      'FL-A3F9-C21B-7E4D'
    );
    expect(service.certificateReference('tok123')).toBe('FL-TOK1-23');
  });
});

describe('regenerateCertificatePdf (explicit, opt-in)', () => {
  it('is a dry run by default: reports the new link, renders and uploads nothing', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    const result = await service.regenerateCertificatePdf('cert-1');
    expect(result).toEqual({
      certificateId: 'cert-1',
      pdfKey: CERT.pdfKey,
      verifyUrl: 'https://lms.example/verify/tok123',
      issuedAt: CERT.issuedAt,
      uploaded: false,
    });
    const { generateCertificatePdf } = await import('./certificatePdf.js');
    expect(generateCertificatePdf).not.toHaveBeenCalled();
    expect(storage.uploads).toHaveLength(0);
  });

  it('when confirmed, replaces the same storage key with the same token, issue date and title', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    const result = await service.regenerateCertificatePdf('cert-1', { dryRun: false });
    expect(result.uploaded).toBe(true);
    expect(storage.uploads).toHaveLength(1);
    expect(storage.uploads[0]!.options).toMatchObject({
      public_id: CERT.pdfKey,
      resource_type: 'raw',
      type: 'private',
      overwrite: true,
      invalidate: true,
    });
    const { generateCertificatePdf } = await import('./certificatePdf.js');
    expect(generateCertificatePdf).toHaveBeenCalledWith({
      studentName: 'Asha',
      courseTitle: CERT.courseTitle,
      issuingBody: CERT.issuingBody,
      issuedAt: CERT.issuedAt,
      verifyUrl: 'https://lms.example/verify/tok123',
      reference: 'FL-TOK1-23',
    });
  });

  it('never creates, updates or deletes database records', async () => {
    db.certificate.findUnique.mockResolvedValue(CERT);
    await service.regenerateCertificatePdf('cert-1', { dryRun: false });
    expect(db.certificate.create).not.toHaveBeenCalled();
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(storage.destroy).not.toHaveBeenCalled();
  });

  it('refuses when the verification URL is misconfigured in production, before uploading', async () => {
    urls.nodeEnv = 'production';
    urls.publicVerifyBaseUrl = '';
    db.certificate.findUnique.mockResolvedValue(CERT);
    await expect(
      service.regenerateCertificatePdf('cert-1', { dryRun: false })
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(storage.uploads).toHaveLength(0);
  });

  it('404s for an unknown certificate', async () => {
    await expect(service.regenerateCertificatePdf('nope')).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('refuses when storage is not configured', async () => {
    storage.configured = false;
    db.certificate.findUnique.mockResolvedValue(CERT);
    await expect(service.regenerateCertificatePdf('cert-1')).rejects.toMatchObject({
      statusCode: 503,
    });
  });
});
