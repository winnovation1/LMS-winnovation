import type { Notification, NotificationType as PrismaNotificationType } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';
import { ApiError } from '../../utils/ApiError.js';

export type NotificationType =
  | 'booking_created'
  | 'booking_cancelled'
  | 'milestone_reviewed'
  | 'investor_access_granted'
  | 'class_scheduled'
  | 'session_cancelled'
  | 'class_updated'
  | 'certificate_issued'
  | 'hr_message'
  | 'batch_assigned'
  | 'resource_shared'
  | 'assessment_graded'
  | 'enrollment_request'
  | 'enrollment_decided'
  | 'notice_published';

export async function createNotification(
  userId: string,
  type: NotificationType,
  title: string,
  body?: string,
  dedupeKey?: string
): Promise<void> {
  const data = { userId, type: toPrismaEnum<PrismaNotificationType>(type), title, body, dedupeKey };
  if (dedupeKey) {
    await prisma.notification.createMany({ data: [data], skipDuplicates: true });
    return;
  }
  await prisma.notification.create({ data });
}

export async function listMyNotifications(userId: string): Promise<Notification[]> {
  return prisma.$queryRaw<Notification[]>`
    SELECT id, "userId", type, title, body, read, "createdAt", "noticeId"
    FROM "Notification"
    WHERE "userId" = ${userId}
    ORDER BY "createdAt" DESC
    LIMIT 50
  `;
}

export async function markRead(userId: string, notificationId: string): Promise<void> {
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
  });
  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }
  await prisma.notification.update({ where: { id: notificationId }, data: { read: true } });
}

export async function markAllRead(userId: string): Promise<void> {
  await prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } });
}

export async function replyToNotification(
  userId: string,
  notificationId: string,
  message: string
): Promise<{ deliveredAt: string }> {
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
  });
  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }

  const match = notification.title.match(/^Message from ([^\s(]+)\s*\((.+)\)$/);
  if (!match) {
    throw new ApiError(400, 'Only direct session messages can be replied to');
  }
  const recipientEmail = match[1]?.trim() ?? '';
  const sessionTitle = match[2]?.trim() ?? 'Mentor Session';

  const [recipient, sender] = await Promise.all([
    prisma.user.findFirst({
      where: { email: { equals: recipientEmail, mode: 'insensitive' } },
      select: { id: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    }),
  ]);
  if (!recipient) {
    throw new ApiError(404, 'Recipient account no longer exists');
  }

  const senderEmail = sender?.email ?? 'User';
  await prisma.$transaction([
    ...(notification.read
      ? []
      : [
          prisma.notification.update({
            where: { id: notification.id },
            data: { read: true },
          }),
        ]),
    prisma.notification.create({
      data: {
        userId: recipient.id,
        type: toPrismaEnum<PrismaNotificationType>('booking_created'),
        title: `Message from ${senderEmail} (${sessionTitle})`,
        body: message,
      },
    }),
  ]);

  return { deliveredAt: new Date().toISOString() };
}
