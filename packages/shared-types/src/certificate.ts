export interface CertificateDto {
  id: string;
  courseTitle: string;
  issuingBody: string;
  token: string;
  issuedAt: string;
  verifyUrl: string;
  downloadUrl: string;
}

// Deliberately minimal — a public, unauthenticated, rate-limited endpoint
// must never leak more than confirmation data (architecture doc §8.3).
export interface CertificateVerificationDto {
  valid: boolean;
  studentName?: string;
  courseTitle?: string;
  issuingBody?: string;
  issuedAt?: string;
}

/** Offline courses: share of HELD sessions a student must attend (present or excused). */
export const OFFLINE_MIN_ATTENDANCE_PERCENT = 80;

/** Offline courses only: attendance against the sessions actually held. */
export interface AttendanceSummaryDto {
  /** Held sessions attended (present or excused). */
  attended: number;
  /** Sessions held (status "completed"); cancelled sessions never count. */
  held: number;
  /** Sessions still scheduled. */
  remaining: number;
  /** attended / held, floored; 0 when none held. */
  percent: number;
  meetsThreshold: boolean;
}

/**
 * A student's progress through a course, computed on the server from stored
 * records only (never from a client-sent percentage).
 *  - online: lessons completed — videos by verified watching, text-only
 *    lessons by the student marking them read.
 *  - offline: sessions attended out of the syllabus days for progress;
 *    `isComplete` follows the attendance policy (see `attendance`).
 */
export interface CourseCompletionDto {
  modulesCompleted: number;
  modulesTotal: number;
  /** Floored, so 199 of 200 never shows as 100. */
  percent: number;
  /** The course's completion rule is met (online: every lesson; offline: attendance policy). */
  isComplete: boolean;
  attendance?: AttendanceSummaryDto;
}
