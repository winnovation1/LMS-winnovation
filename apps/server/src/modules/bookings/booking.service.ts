import { Role } from '@forge-loom/shared-types';
import type { Booking, Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';
import { ApiError } from '../../utils/ApiError.js';
import { createNotification } from '../notifications/notification.service.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import type {
  CreateBookingInput,
  SendBookingMessageInput,
  UpdateBookingInput,
} from './booking.validation.js';

// Either side can initiate — a Student booking a mentor, or a Mentor
// scheduling with one of their students — since both existing mock pages
// (Student's Mentor Sessions, Mentor's own Sessions) had their own
// "schedule" affordance. `counterpartEmail` is whichever role the caller
// isn't: a mentor's email when a student books, a student's email when a
// mentor schedules. A Sponsor booking a College Admin (wireframe §6 "book a
// meet") reuses the same model/field names — `mentorId` just means
// "the other party" once a Sponsor is the requester.
export async function createBooking(
  viewer: AuthenticatedUser,
  input: CreateBookingInput
): Promise<Booking> {
  const rawEmails = [
    ...(input.counterpartEmail ? [input.counterpartEmail] : []),
    ...(input.counterpartEmails ?? []),
  ];
  const emails = Array.from(
    new Set(rawEmails.map((email) => email.trim().toLowerCase()).filter(Boolean))
  );
  const primaryEmail = emails[0];
  if (!primaryEmail) {
    throw new ApiError(400, 'At least one student or counterpart email is required');
  }

  let requesterId: string;
  let mentorId: string;
  let attendeeIds: string[] = [];

  if (viewer.role === Role.Sponsor) {
    const collegeAdmin = await prisma.user.findFirst({
      where: {
        email: { equals: primaryEmail, mode: 'insensitive' },
        role: toPrismaEnum<PrismaRole>(Role.CollegeAdmin),
      },
    });
    if (!collegeAdmin) {
      throw new ApiError(400, `No college admin account found for ${primaryEmail}`);
    }
    requesterId = viewer.userId;
    mentorId = collegeAdmin.id;
  } else if (viewer.role === Role.Student) {
    const mentor = await prisma.user.findFirst({
      where: {
        email: { equals: primaryEmail, mode: 'insensitive' },
        role: toPrismaEnum<PrismaRole>(Role.Mentor),
        collegeId: viewer.collegeId,
      },
    });
    if (!mentor) {
      throw new ApiError(400, `No mentor account found for ${primaryEmail} at this college`);
    }
    requesterId = viewer.userId;
    mentorId = mentor.id;
  } else {
    const students = await prisma.user.findMany({
      where: {
        role: toPrismaEnum<PrismaRole>(Role.Student),
        collegeId: viewer.collegeId,
        OR: emails.map((email) => ({ email: { equals: email, mode: 'insensitive' } })),
      },
    });
    const foundByEmail = new Map(students.map((s) => [s.email.toLowerCase(), s]));
    const missing = emails.filter((email) => !foundByEmail.has(email));
    if (missing.length > 0) {
      throw new ApiError(
        400,
        `No student account found at this college for: ${missing.join(', ')}`
      );
    }

    const orderedStudents = emails
      .map((email) => foundByEmail.get(email))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));

    requesterId = orderedStudents[0]!.id;
    mentorId = viewer.userId;
    attendeeIds = Array.from(new Set(orderedStudents.map((s) => s.id)));
  }

  const booking = await prisma.booking.create({
    data: {
      requesterId,
      mentorId,
      attendeeIds,
      title: input.title,
      scheduledAt: new Date(input.scheduledAt),
      durationMinutes: input.durationMinutes ?? 30,
      agenda: input.agenda ?? [],
      meetingLink: input.meetingLink ?? 'https://meet.google.com/forgeloom-mentor-1',
    },
  });

  const recipientIds =
    attendeeIds.length > 0 && viewer.userId === mentorId
      ? attendeeIds
      : [viewer.userId === requesterId ? mentorId : requesterId];

  await Promise.all(
    recipientIds.map((notifyUserId) =>
      createNotification(
        notifyUserId,
        'booking_created',
        `New session scheduled: ${input.title}`,
        `Scheduled for ${new Date(input.scheduledAt).toLocaleString()}`
      )
    )
  );

  return booking;
}

export async function listMyBookings(viewer: AuthenticatedUser): Promise<Booking[]> {
  return prisma.booking.findMany({
    where: {
      OR: [
        { requesterId: viewer.userId },
        { mentorId: viewer.userId },
        { attendeeIds: { has: viewer.userId } },
      ],
    },
    orderBy: { scheduledAt: 'desc' },
  });
}

function canManageBooking(booking: Booking, viewer: AuthenticatedUser): boolean {
  return booking.requesterId === viewer.userId || booking.mentorId === viewer.userId;
}

export async function updateBooking(
  bookingId: string,
  viewer: AuthenticatedUser,
  input: UpdateBookingInput
): Promise<Booking> {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) {
    throw new ApiError(404, 'Booking not found');
  }
  if (!canManageBooking(booking, viewer)) {
    throw new ApiError(403, 'You do not have access to this booking');
  }

  const nextScheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : undefined;
  const rescheduled =
    nextScheduledAt !== undefined && nextScheduledAt.getTime() !== booking.scheduledAt.getTime();
  const statusChanged = input.status !== undefined && input.status !== booking.status;

  const updated = await prisma.booking.update({
    where: { id: bookingId },
    data: {
      ...(input.note !== undefined && { note: input.note }),
      ...(input.agenda !== undefined && { agenda: input.agenda }),
      ...(input.meetingLink !== undefined && { meetingLink: input.meetingLink }),
      ...(nextScheduledAt !== undefined && { scheduledAt: nextScheduledAt }),
      ...(statusChanged && { status: input.status }),
    },
  });

  const notifyRecipientIds =
    viewer.userId === booking.requesterId
      ? [booking.mentorId]
      : Array.from(new Set([booking.requesterId, ...booking.attendeeIds]));

  if (statusChanged && input.status === 'cancelled') {
    await Promise.all(
      notifyRecipientIds.map((uid) =>
        createNotification(uid, 'booking_cancelled', `Session cancelled: ${booking.title}`)
      )
    );
  } else if (rescheduled && nextScheduledAt) {
    await Promise.all(
      notifyRecipientIds.map((uid) =>
        createNotification(
          uid,
          'booking_created',
          `Session rescheduled: ${booking.title}`,
          `New time: ${nextScheduledAt.toLocaleString()}`
        )
      )
    );
  }

  return updated;
}

export async function sendBookingMessage(
  bookingId: string,
  viewer: AuthenticatedUser,
  input: SendBookingMessageInput
): Promise<{ deliveredAt: string }> {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) {
    throw new ApiError(404, 'Booking not found');
  }

  const isParticipant =
    booking.requesterId === viewer.userId ||
    booking.mentorId === viewer.userId ||
    booking.attendeeIds.includes(viewer.userId);
  if (!isParticipant) {
    throw new ApiError(403, 'You do not have access to this booking');
  }

  const sender = await prisma.user.findUnique({
    where: { id: viewer.userId },
    select: { email: true },
  });
  const senderLabel = sender?.email ?? 'A session participant';

  const recipientIds =
    viewer.userId === booking.mentorId
      ? Array.from(new Set([booking.requesterId, ...booking.attendeeIds]))
      : [booking.mentorId];

  await Promise.all(
    recipientIds.map((uid) =>
      createNotification(
        uid,
        'booking_created',
        `Message from ${senderLabel} (${booking.title})`,
        input.message
      )
    )
  );

  return { deliveredAt: new Date().toISOString() };
}
