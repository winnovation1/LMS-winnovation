import type { AttendanceHistoryEntryDto, CourseSessionDto } from '@forge-loom/shared-types';
import type { CourseSession } from '@prisma/client';
import type { AttendanceHistoryRow } from './session.service.js';

export function toSessionDto(session: CourseSession): CourseSessionDto {
  return {
    id: session.id,
    courseId: session.courseId,
    cohortId: session.cohortId,
    batchName: null,
    dayNumber: session.dayNumber,
    scheduledDate: session.scheduledDate.toISOString(),
    endsAt: session.endsAt ? session.endsAt.toISOString() : null,
    title: session.title,
    description: session.description,
    topic: session.topic,
    instructions: session.instructions,
    meetingLink: session.meetingLink,
    meetingPlatform: session.meetingPlatform,
    mode: session.mode,
    status: session.status,
    cancelReason: session.cancelReason,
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
