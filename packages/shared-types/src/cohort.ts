export type CohortPhase = 'activation' | 'bootcamp' | 'citadel';

/** A user shown by name in another record (batch trainer, mentor, ...). */
export interface PersonRefDto {
  id: string;
  name: string;
  email: string;
}

export interface CohortCourseRefDto {
  id: string;
  title: string;
  deliveryMode: 'online' | 'offline';
  status: 'draft' | 'published' | 'archived';
}

/**
 * A batch. The LMS stores batches as `Cohort` rows; a batch links one
 * college, optionally one course, one trainer, one mentor and its students.
 */
export interface CohortDto {
  id: string;
  collegeId: string;
  collegeName: string | null;
  name: string;
  description: string | null;
  startDate: string;
  endDate: string;
  phase: CohortPhase;
  course: CohortCourseRefDto | null;
  trainer: PersonRefDto | null;
  mentor: PersonRefDto | null;
  studentCount: number;
  /** Average course completion of the batch's students (0 without a course). */
  progressPercent: number;
  createdAt: string;
}

export interface CohortMemberDto {
  studentId: string;
  name: string;
  email: string;
  joinedAt: string;
  /** Enrollment on the batch's course, if it has one. */
  enrollmentStatus: 'pending_payment' | 'active' | 'completed' | 'refunded' | null;
  progressPercent: number;
  modulesCompleted: number;
  modulesTotal: number;
  /** Offline courses only. */
  attendancePercent: number | null;
  isComplete: boolean;
}

export interface CohortDetailDto extends CohortDto {
  members: CohortMemberDto[];
}

export interface CreatedStudentAccountDto {
  name: string;
  email: string;
  /** Shown once so the admin can share it; the student should change it. */
  temporaryPassword: string;
}

export interface CohortMembershipResultDto {
  added: number;
  alreadyMembers: number;
  created: CreatedStudentAccountDto[];
  /** Emails with no student account (and createMissing was off). */
  notFound: string[];
  invalid: { row: number; value: string; reason: string }[];
}

export interface CohortMemberImportRow {
  name?: string;
  email: string;
}
