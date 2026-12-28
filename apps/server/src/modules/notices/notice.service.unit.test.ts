import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@forge-loom/shared-types';

const mocks = vi.hoisted(() => ({
  user: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
  college: { findUnique: vi.fn() },
  notice: { findUnique: vi.fn(), create: vi.fn(), findUniqueOrThrow: vi.fn(), findMany: vi.fn() },
  notification: { createMany: vi.fn() },
  $transaction: vi.fn(),
  uploads: [] as Record<string, unknown>[],
  destroyed: [] as string[],
  privateDownloadUrl: vi.fn(),
}));

vi.mock('../../config/prisma.js', () => ({ prisma: mocks }));
vi.mock('../../config/env.js', () => ({ env: { cloudinary: { cloudName: 'test-cloud', apiKey: 'test-key', apiSecret: 'test-secret' } } }));
vi.mock('../../config/cloudinary.js', () => ({
  cloudinary: {
    uploader: {
      upload_stream: (options: Record<string, unknown>, callback: (error: Error | null, result?: unknown) => void) => ({
        end: (buffer: Buffer) => {
          mocks.uploads.push({ options, bytes: buffer.length });
          callback(null, { public_id: options.public_id });
        },
      }),
      destroy: vi.fn(async (publicId: string) => { mocks.destroyed.push(publicId); }),
    },
    utils: { private_download_url: mocks.privateDownloadUrl },
  },
}));

const { getAttachmentDownloadUrl, getNotice, listNotices, publishNotice, validateNoticeFile } = await import('./notice.service.js');

const TRAINER = { userId: 'trainer-1', role: Role.Trainer, collegeId: 'college-1' };
const INPUT = {
  title: 'Exam timetable',
  description: 'The timetable is available.',
  collegeId: 'college-1',
  category: 'examination' as const,
  priority: 'important' as const,
  idempotencyKey: 'request-1234567890123456',
};
const NOTICE = {
  id: 'notice-1',
  title: INPUT.title,
  description: INPUT.description,
  category: INPUT.category,
  priority: INPUT.priority,
  collegeId: 'college-1',
  publisherId: TRAINER.userId,
  idempotencyKey: INPUT.idempotencyKey,
  publishedAt: new Date('2026-12-26T10:00:00.000Z'),
  college: { id: 'college-1', name: 'College One' },
  publisher: { id: TRAINER.userId, email: 'asha.trainer@example.test' },
  attachments: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.uploads = [];
  mocks.destroyed = [];
  mocks.user.findFirst.mockResolvedValue({ id: TRAINER.userId, email: 'asha.trainer@example.test' });
  mocks.user.findUnique.mockResolvedValue({ role: 'trainer', status: 'active', collegeId: 'college-1' });
  mocks.user.findMany.mockResolvedValue([
    { id: 'student-1', email: 'student@example.test' },
    { id: 'college-admin-1', email: 'admin@example.test' },
    { id: 'forge-admin-1', email: 'super@example.test' },
    { id: 'student-1', email: 'student@example.test' },
  ]);
  mocks.college.findUnique.mockResolvedValue({ id: 'college-1', name: 'College One' });
  mocks.notice.findUnique.mockResolvedValue(null);
  mocks.notice.findUniqueOrThrow.mockResolvedValue(NOTICE);
  mocks.notice.create.mockResolvedValue({ id: NOTICE.id, title: NOTICE.title, category: NOTICE.category, priority: NOTICE.priority, publishedAt: NOTICE.publishedAt });
  mocks.notice.findMany.mockResolvedValue([NOTICE]);
  mocks.notification.createMany.mockResolvedValue({ count: 3 });
  mocks.$transaction.mockImplementation(async (callback) => callback(mocks));
  mocks.privateDownloadUrl.mockReturnValue('https://res.cloudinary.com/test-cloud/private/notices/file.pdf?sig=short-lived');
});

describe('notice publication and access', () => {
  it('publishes once and creates one persistent notification for each deduplicated college recipient', async () => {
    const result = await publishNotice(TRAINER, INPUT, []);
    expect(result.created).toBe(true);
    expect(result.notice.collegeName).toBe('College One');
    expect(mocks.notice.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ publisherId: TRAINER.userId, collegeId: 'college-1' }) }));
    expect(mocks.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true,
      data: expect.arrayContaining([
        expect.objectContaining({ userId: 'student-1', noticeId: NOTICE.id, type: 'notice_published' }),
        expect.objectContaining({ userId: 'college-admin-1', noticeId: NOTICE.id }),
        expect.objectContaining({ userId: 'forge-admin-1', noticeId: NOTICE.id }),
      ]),
    }));
    const notificationData = mocks.notification.createMany.mock.calls[0]![0].data;
    expect(notificationData).toHaveLength(3);
    expect(mocks.$transaction).toHaveBeenCalledOnce();
  });

  it('rejects a forged college ID before writing a notice', async () => {
    await expect(publishNotice(TRAINER, { ...INPUT, collegeId: 'other-college' }, [])).rejects.toThrow(/assigned college/);
    expect(mocks.notice.create).not.toHaveBeenCalled();
    expect(mocks.notification.createMany).not.toHaveBeenCalled();
  });

  it('returns the existing notice for a retried idempotency key', async () => {
    mocks.notice.findUnique.mockResolvedValue(NOTICE);
    const result = await publishNotice(TRAINER, INPUT, []);
    expect(result).toMatchObject({ created: false, notice: { id: NOTICE.id } });
    expect(mocks.$transaction).not.toHaveBeenCalled();
    expect(mocks.notification.createMany).not.toHaveBeenCalled();
  });

  it('limits notices to the publisher, the student/admin college, and Super Admin', async () => {
    await listNotices(TRAINER);
    expect(mocks.notice.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { publisherId: TRAINER.userId } }));
    mocks.notice.findUnique.mockResolvedValue(NOTICE);
    const student = { userId: 'student-1', role: Role.Student, collegeId: 'college-1' };
    mocks.user.findUnique.mockResolvedValue({ role: 'student', status: 'active', collegeId: 'college-1' });
    await expect(getNotice(student, NOTICE.id)).resolves.toMatchObject({ id: NOTICE.id });
    mocks.notice.findUnique.mockResolvedValue(NOTICE);
    mocks.user.findUnique.mockResolvedValue({ role: 'student', status: 'active', collegeId: 'college-2' });
    await expect(getNotice({ ...student, collegeId: 'college-2' }, NOTICE.id)).rejects.toThrow('Notice not found');
    mocks.user.findUnique.mockResolvedValue({ role: 'forge_admin', status: 'active', collegeId: null });
    await expect(getNotice({ userId: 'forge-1', role: Role.ForgeAdmin }, NOTICE.id)).resolves.toMatchObject({ id: NOTICE.id });
  });

  it('stores attachments privately and returns a short-lived URL only after audience authorization', async () => {
    const pdf = Buffer.from('%PDF-1.7\nprivate notice');
    const file = { originalname: 'exam.pdf', size: pdf.length, buffer: pdf } as Express.Multer.File;
    mocks.notice.findUniqueOrThrow.mockResolvedValue({ ...NOTICE, attachments: [{ id: 'file-1', publicId: 'forge-loom/notices/file.pdf', fileName: 'exam.pdf', mimeType: 'application/pdf', bytes: pdf.length }] });
    await publishNotice(TRAINER, INPUT, [file]);
    expect(mocks.uploads[0]!.options).toMatchObject({ resource_type: 'raw', type: 'private' });
    mocks.notice.findUnique.mockResolvedValue({ ...NOTICE, attachments: [{ id: 'file-1', publicId: 'forge-loom/notices/file.pdf' }] });
    mocks.user.findUnique.mockResolvedValue({ role: 'student', status: 'active', collegeId: 'college-1' });
    await expect(getAttachmentDownloadUrl({ userId: 'student-1', role: Role.Student, collegeId: 'college-1' }, NOTICE.id, 'file-1'))
      .resolves.toMatchObject({ url: expect.stringContaining('private/notices/file.pdf') });
    expect(mocks.privateDownloadUrl).toHaveBeenCalledWith('forge-loom/notices/file.pdf', '', expect.objectContaining({ type: 'private', resource_type: 'raw' }));
    mocks.user.findUnique.mockResolvedValue({ role: 'student', status: 'active', collegeId: 'college-2' });
    await expect(getAttachmentDownloadUrl({ userId: 'student-2', role: Role.Student, collegeId: 'college-2' }, NOTICE.id, 'file-1')).rejects.toThrow('Notice not found');
  });

  it('rejects mismatched and oversized attachments', () => {
    const invalid = { originalname: 'photo.png', size: 5, buffer: Buffer.from('%PDF-') } as Express.Multer.File;
    expect(() => validateNoticeFile(invalid)).toThrow(/does not match its extension/);
    const oversized = { originalname: 'big.pdf', size: 10 * 1024 * 1024 + 1, buffer: Buffer.from('%PDF-') } as Express.Multer.File;
    expect(() => validateNoticeFile(oversized)).toThrow(/10 MB or smaller/);
  });

  it('does not report publication when notification persistence fails in the transaction', async () => {
    mocks.notification.createMany.mockRejectedValue(new Error('notification insert failed'));
    await expect(publishNotice(TRAINER, INPUT, [])).rejects.toThrow('notification insert failed');
    expect(mocks.$transaction).toHaveBeenCalledOnce();
  });
});
