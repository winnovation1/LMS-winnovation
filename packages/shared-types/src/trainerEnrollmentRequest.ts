export type TrainerEnrollmentRequestStatus = 'pending' | 'approved' | 'rejected' | 'paid';

export interface TrainerEnrollmentRequestDto {
  id: string;
  trainerId: string;
  studentId: string;
  courseId: string;
  collegeId: string;
  status: TrainerEnrollmentRequestStatus;
  requestedAt: string;
}

export interface CollegeEnrollmentRequestDto extends TrainerEnrollmentRequestDto {
  student: {
    id: string;
    email: string;
  };
  trainer: {
    id: string;
    email: string;
  };
  course: {
    id: string;
    title: string;
  };
}

export type BulkEnrollmentPreviewStatus =
  | 'ready'
  | 'invalid_email'
  | 'duplicate'
  | 'unknown_student'
  | 'inactive_student'
  | 'not_student'
  | 'wrong_college'
  | 'already_enrolled'
  | 'existing_request';

export interface BulkEnrollmentPreviewRow {
  rowNumber: number;
  email: string;
  status: BulkEnrollmentPreviewStatus;
  reason?: string;
  studentId?: string;
  requestState?: 'rejected';
}

export interface BulkEnrollmentPreviewSummary {
  total: number;
  ready: number;
  skipped: number;
}

export interface BulkEnrollmentPreviewDto {
  summary: BulkEnrollmentPreviewSummary;
  rows: BulkEnrollmentPreviewRow[];
}

export type BulkEnrollmentConfirmStatus = 'created' | 'reused_rejected' | 'skipped';

export interface BulkEnrollmentConfirmRow {
  studentId: string;
  status: BulkEnrollmentConfirmStatus;
  reason?: string;
}

export interface BulkEnrollmentConfirmDto {
  summary: {
    requested: number;
    created: number;
    reusedRejected: number;
    skipped: number;
  };
  results: BulkEnrollmentConfirmRow[];
}

export type BulkEnrollmentApprovalStatus = 'approved' | 'skipped';

export interface BulkEnrollmentApprovalRow {
  requestId: string;
  status: BulkEnrollmentApprovalStatus;
  reason?: string;
}

export interface BulkEnrollmentApprovalDto {
  summary: {
    requested: number;
    approved: number;
    skipped: number;
  };
  results: BulkEnrollmentApprovalRow[];
}
