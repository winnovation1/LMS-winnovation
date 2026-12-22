import type { BookingDto } from '@forge-loom/shared-types';
import type { Booking } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

export async function toBookingDto(booking: Booking): Promise<BookingDto> {
  const allStudentIds = Array.from(new Set([booking.requesterId, ...booking.attendeeIds]));
  const users = await prisma.user.findMany({
    where: { id: { in: [...allStudentIds, booking.mentorId] } },
    select: { id: true, email: true },
  });
  const emailById = new Map(users.map((u) => [u.id, u.email]));

  const attendeeEmails = allStudentIds
    .map((id) => emailById.get(id))
    .filter((email): email is string => Boolean(email));

  return {
    id: booking.id,
    requesterId: booking.requesterId,
    requesterEmail: emailById.get(booking.requesterId) ?? '',
    attendeeIds: allStudentIds,
    attendeeEmails,
    mentorId: booking.mentorId,
    mentorEmail: emailById.get(booking.mentorId) ?? '',
    title: booking.title,
    scheduledAt: booking.scheduledAt.toISOString(),
    durationMinutes: booking.durationMinutes,
    mode: booking.mode,
    status: booking.status,
    agenda: booking.agenda,
    note: booking.note ?? undefined,
    meetingLink: booking.meetingLink ?? undefined,
  };
}
