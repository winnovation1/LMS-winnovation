import type { AttendanceHistoryEntryDto, CourseSessionDto } from '@forge-loom/shared-types';
import type { CourseSession } from '@prisma/client';
import type { AttendanceHistoryRow } from './session.service.js';

export function toSessionDto(session: CourseSession): CourseSessionDto {
  return {
    id: session.id,
    courseId: session.courseId,
    dayNumber: session.dayNumber,
    topic: session.title ?? session.description,
    scheduledDate: session.scheduledDate.toISOString(),
    endsAt: session.endsAt?.toISOString() ?? null,
    mode: session.mode,
    status: session.status,
    cancelReason: session.cancelReason,
    meetingLink: session.meetingLink,
    trainerId: session.trainerId,
  };
}

export function toAttendanceHistoryEntryDto(row: AttendanceHistoryRow): AttendanceHistoryEntryDto {
  return {
    session: toSessionDto(row.session),
    status: row.status,
    markedAt: row.markedAt ? row.markedAt.toISOString() : null,
  };
}
