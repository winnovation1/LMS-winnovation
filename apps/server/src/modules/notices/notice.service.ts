import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Prisma, type Notice, type NoticeAttachment, type NotificationType as PrismaNotificationType } from '@prisma/client';
import type { NoticeDto, NoticePriority } from '@forge-loom/shared-types';
import { cloudinary } from '../../config/cloudinary.js';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { ApiError } from '../../utils/ApiError.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';
import { nameFromEmail } from '../users/displayName.js';
import type { CreateNoticeInput } from './notice.validation.js';

const NOTICE_INCLUDE = {
  college: { select: { id: true, name: true } },
  publisher: { select: { id: true, email: true } },
  attachments: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.NoticeInclude;

type NoticeWithDetails = Prisma.NoticeGetPayload<{ include: typeof NOTICE_INCLUDE }>;
type UploadedAsset = { publicId: string; fileName: string; mimeType: string; bytes: number };
const DOWNLOAD_TTL_SECONDS = 10 * 60;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function requireTrainerCollege(viewer: AuthenticatedUser): string {
  if (viewer.role !== 'trainer') throw new ApiError(403, 'Only Trainers can publish notices');
  if (!viewer.collegeId) throw new ApiError(403, 'This Trainer is not assigned to a college');
  return viewer.collegeId;
}

async function assertCanView(viewer: AuthenticatedUser, notice: Pick<Notice, 'collegeId' | 'publisherId'>): Promise<void> {
  const currentUser = await prisma.user.findUnique({
    where: { id: viewer.userId },
    select: { role: true, status: true, collegeId: true },
  });
  if (!currentUser || currentUser.status !== 'active' || currentUser.role !== viewer.role) throw new ApiError(404, 'Notice not found');
  if (currentUser.role === 'forge_admin') return;
  if (currentUser.role === 'trainer' && notice.publisherId === viewer.userId) return;
  if ((currentUser.role === 'student' || currentUser.role === 'college_admin') && currentUser.collegeId === notice.collegeId) return;
  throw new ApiError(404, 'Notice not found');
}

function canonicalMimeType(extension: string): string | null {
  const types: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
    txt: 'text/plain',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
  };
  return types[extension] ?? null;
}

export function validateNoticeFile(file: Express.Multer.File): UploadedAsset {
  if (file.size < 1) throw new ApiError(400, `${file.originalname}: file is empty`);
  if (file.size > MAX_ATTACHMENT_BYTES) throw new ApiError(413, 'Attachments must be 10 MB or smaller');
  const extension = path.extname(file.originalname).slice(1).toLowerCase();
  const mimeType = canonicalMimeType(extension);
  if (!mimeType) throw new ApiError(400, `${file.originalname}: file type is not allowed`);
  const bytes = file.buffer;
  const isPdf = extension === 'pdf' && bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  const isPng = extension === 'png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = ['jpg', 'jpeg'].includes(extension) && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isGif = extension === 'gif' && ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('ascii'));
  const isWebp = extension === 'webp' && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  const isOfficeZip = ['docx', 'pptx', 'xlsx'].includes(extension) && bytes.subarray(0, 2).toString('ascii') === 'PK';
  const isLegacyOffice = ['doc', 'ppt', 'xls'].includes(extension) && bytes.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  const isText = ['txt', 'csv'].includes(extension) && !bytes.includes(0);
  if (!(isPdf || isPng || isJpeg || isGif || isWebp || isOfficeZip || isLegacyOffice || isText)) {
    throw new ApiError(400, `${file.originalname}: file content does not match its extension`);
  }
  const fileName = path.basename(file.originalname).replace(/[\x00-\x1f\x7f]/g, '_').slice(0, 200);
  return { publicId: '', fileName, mimeType, bytes: file.size };
}

function assertStorageConfigured(): void {
  if (!env.cloudinary.cloudName || !env.cloudinary.apiKey || !env.cloudinary.apiSecret) {
    throw new ApiError(503, 'Notice attachment storage is not configured. Please contact an administrator.');
  }
}

async function uploadPrivateAsset(file: Express.Multer.File, metadata: UploadedAsset): Promise<UploadedAsset> {
  const extension = path.extname(metadata.fileName).slice(1).toLowerCase();
  const publicId = `forge-loom/notices/${randomUUID()}.${extension}`;
  await new Promise<void>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: 'raw', type: 'private', public_id: publicId, overwrite: false },
      (error, result) => {
        if (error || !result) {
          reject(new ApiError(502, 'An attachment could not be stored. Please try again.'));
          return;
        }
        resolve();
      }
    );
    stream.end(file.buffer);
  });
  return { ...metadata, publicId };
}

async function deletePrivateAssets(assets: UploadedAsset[]): Promise<void> {
  await Promise.all(assets.map(async ({ publicId }) => {
    if (!publicId) return;
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: 'raw', type: 'private', invalidate: true });
    } catch (error) {
      console.error('Could not delete an orphaned notice attachment:', error);
    }
  }));
}

function noticeDto(notice: NoticeWithDetails): NoticeDto {
  return {
    id: notice.id,
    title: notice.title,
    description: notice.description,
    collegeId: notice.collegeId,
    collegeName: notice.college.name,
    category: notice.category,
    priority: notice.priority,
    status: 'published',
    publishedAt: notice.publishedAt.toISOString(),
    publisher: { id: notice.publisher.id, name: nameFromEmail(notice.publisher.email) },
    attachments: notice.attachments.map((attachment) => ({
      id: attachment.id,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      bytes: attachment.bytes,
      downloadUrl: `/api/notices/${notice.id}/attachments/${attachment.id}/download-url`,
    })),
  };
}

async function recipientsForCollege(db: Pick<Prisma.TransactionClient, 'user'>, collegeId: string): Promise<{ id: string; email: string }[]> {
  const users = await db.user.findMany({
    where: {
      status: 'active',
      OR: [
        { role: 'student', collegeId },
        { role: 'college_admin', collegeId },
        { role: 'forge_admin' },
      ],
    },
    select: { id: true, email: true },
  });
  return [...new Map(users.map((user) => [user.id, user])).values()];
}

async function ensureNoticeNotifications(
  db: Prisma.TransactionClient,
  notice: { id: string; title: string; category: string; priority: NoticePriority; publishedAt: Date },
  collegeName: string,
  publisherName: string,
  recipients: { id: string }[]
): Promise<void> {
  if (recipients.length === 0) return;
  const publishedAt = notice.publishedAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  await db.notification.createMany({
    data: recipients.map(({ id }) => ({
      userId: id,
      noticeId: notice.id,
      type: toPrismaEnum<PrismaNotificationType>('notice_published'),
      title: notice.title,
      body: `${publisherName} published a ${notice.priority} ${notice.category.replaceAll('_', ' ')} notice for ${collegeName} on ${publishedAt}.`,
    })),
    skipDuplicates: true,
  });
}

export async function listNoticeColleges(viewer: AuthenticatedUser) {
  const collegeId = requireTrainerCollege(viewer);
  const trainer = await prisma.user.findFirst({
    where: { id: viewer.userId, role: 'trainer', status: 'active', collegeId },
    select: { id: true },
  });
  if (!trainer) return [];
  const college = await prisma.college.findUnique({ where: { id: collegeId }, select: { id: true, name: true } });
  return college ? [college] : [];
}

export async function listNotices(viewer: AuthenticatedUser): Promise<NoticeDto[]> {
  const currentUser = await prisma.user.findUnique({ where: { id: viewer.userId }, select: { role: true, status: true, collegeId: true } });
  if (!currentUser || currentUser.status !== 'active' || currentUser.role !== viewer.role) return [];
  let where: Prisma.NoticeWhereInput;
  if (currentUser.role === 'forge_admin') where = {};
  else if (currentUser.role === 'trainer') where = { publisherId: viewer.userId };
  else if ((currentUser.role === 'student' || currentUser.role === 'college_admin') && currentUser.collegeId) where = { collegeId: currentUser.collegeId };
  else return [];
  const notices = await prisma.notice.findMany({ where, include: NOTICE_INCLUDE, orderBy: { publishedAt: 'desc' } });
  return notices.map(noticeDto);
}

export async function getNotice(viewer: AuthenticatedUser, noticeId: string): Promise<NoticeDto> {
  const notice = await prisma.notice.findUnique({ where: { id: noticeId }, include: NOTICE_INCLUDE });
  if (!notice) throw new ApiError(404, 'Notice not found');
  await assertCanView(viewer, notice);
  return noticeDto(notice);
}

export async function publishNotice(
  viewer: AuthenticatedUser,
  input: CreateNoticeInput,
  files: Express.Multer.File[]
): Promise<{ notice: NoticeDto; created: boolean }> {
  const authorizedCollegeId = requireTrainerCollege(viewer);
  if (input.collegeId !== authorizedCollegeId) throw new ApiError(403, 'You can only publish notices for your assigned college');
  const trainer = await prisma.user.findFirst({
    where: { id: viewer.userId, role: 'trainer', status: 'active', collegeId: authorizedCollegeId },
    select: { id: true, email: true },
  });
  if (!trainer) throw new ApiError(403, 'Trainer authorization is no longer active');
  const college = await prisma.college.findUnique({ where: { id: authorizedCollegeId }, select: { id: true, name: true } });
  if (!college) throw new ApiError(404, 'College not found');
  const existing = await prisma.notice.findUnique({
    where: { publisherId_idempotencyKey: { publisherId: viewer.userId, idempotencyKey: input.idempotencyKey } },
    include: NOTICE_INCLUDE,
  });
  if (existing) return { notice: noticeDto(existing), created: false };

  const metadata = files.map(validateNoticeFile);
  if (files.length > 0) assertStorageConfigured();
  const uploaded: UploadedAsset[] = [];
  try {
    for (let index = 0; index < files.length; index += 1) {
      uploaded.push(await uploadPrivateAsset(files[index]!, metadata[index]!));
    }
    const notice = await prisma.$transaction(async (tx) => {
      const recipients = await recipientsForCollege(tx, college.id);
      const row = await tx.notice.create({
        data: {
          title: input.title,
          description: input.description,
          category: input.category,
          priority: input.priority,
          collegeId: college.id,
          publisherId: trainer.id,
          idempotencyKey: input.idempotencyKey,
          attachments: { create: uploaded },
        },
      });
      await ensureNoticeNotifications(tx, row, college.name, nameFromEmail(trainer.email), recipients);
      return tx.notice.findUniqueOrThrow({ where: { id: row.id }, include: NOTICE_INCLUDE });
    });
    return { notice: noticeDto(notice), created: true };
  } catch (error) {
    await deletePrivateAssets(uploaded);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const duplicate = await prisma.notice.findUnique({
        where: { publisherId_idempotencyKey: { publisherId: viewer.userId, idempotencyKey: input.idempotencyKey } },
        include: NOTICE_INCLUDE,
      });
      if (duplicate) return { notice: noticeDto(duplicate), created: false };
    }
    throw error;
  }
}

export async function getAttachmentDownloadUrl(viewer: AuthenticatedUser, noticeId: string, attachmentId: string) {
  const notice = await prisma.notice.findUnique({
    where: { id: noticeId },
    include: { attachments: { where: { id: attachmentId }, take: 1 } },
  });
  if (!notice) throw new ApiError(404, 'Notice not found');
  await assertCanView(viewer, notice);
  const attachment: NoticeAttachment | undefined = notice.attachments[0];
  if (!attachment) throw new ApiError(404, 'Attachment not found');
  if (!env.cloudinary.cloudName || !env.cloudinary.apiKey || !env.cloudinary.apiSecret) {
    throw new ApiError(503, 'Notice attachment storage is not configured. Please contact an administrator.');
  }
  const expiresAt = Math.floor(Date.now() / 1000) + DOWNLOAD_TTL_SECONDS;
  const url = cloudinary.utils.private_download_url(attachment.publicId, '', {
    resource_type: 'raw',
    type: 'private',
    expires_at: expiresAt,
    attachment: true,
  });
  return { url, expiresAt: new Date(expiresAt * 1000).toISOString() };
}
