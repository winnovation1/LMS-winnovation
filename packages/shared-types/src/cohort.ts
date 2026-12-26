export type CohortPhase = 'activation' | 'bootcamp' | 'citadel';
export type CohortStatus = 'active' | 'archived';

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
  status: CohortStatus;
  course: CohortCourseRefDto | null;
  trainer: PersonRefDto | null;
  mentor: PersonRefDto | null;
  studentCount: number;
  /** Average course completion of the batch's students (0 without a course). */
  progressPercent: number;
  createdAt: string;
}

export interface CohortOptionsDto {
  colleges: { id: string; name: string }[];
  courses: { id: string; title: string; status: 'draft' | 'published' | 'archived' }[];
  trainers: PersonRefDto[];
  mentors: PersonRefDto[];
  students: PersonRefDto[];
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
  temporaryPassword?: string;
  setupUrl?: string;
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
