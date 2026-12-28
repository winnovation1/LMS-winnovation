import type { CertificateEligibilityDto, CourseCompletionDto } from './certificate.js';

// Trainer-scheduled sessions support in-person and live-online classes.
// Self-paced is retained for a future unified calendar/progress experience.
export type CourseSessionMode = 'offline' | 'live_online' | 'self_paced';
export type CourseSessionStatus = 'scheduled' | 'completed' | 'cancelled';
export type AttendanceStatus = 'present' | 'absent' | 'excused';
export type MeetingPlatform = 'google_meet' | 'zoom' | 'microsoft_teams' | 'other';

export interface CourseSessionDto {
  id: string;
  courseId: string;
  cohortId: string | null;
  batchName: string | null;
  dayNumber: number;
  scheduledDate: string;
  endsAt: string | null;
  title: string | null;
  description: string | null;
  topic: string | null;
  instructions: string | null;
  meetingLink: string | null;
  meetingPlatform: MeetingPlatform | null;
  mode: CourseSessionMode;
  status: CourseSessionStatus;
  cancelReason: string | null;
  trainerId: string | null;
}

export interface RosterEntryDto {
  studentId: string;
  studentName: string;
  email: string;
  batchNames: string[];
  attendancePercent: number | null;
  assignmentProgress: { submitted: number; total: number };
  assessmentProgress: { submitted: number; total: number };
  enrollmentId: string;
  enrollmentStatus: 'pending_payment' | 'active' | 'completed' | 'refunded';
  completion: CourseCompletionDto;
  eligibility: CertificateEligibilityDto;
  certificate: { id: string; issuedAt: string } | null;
}

export interface AttendanceHistoryEntryDto {
  session: CourseSessionDto;
  status: AttendanceStatus | null;
  markedAt: string | null;
}

export interface StudentCourseClassroomDto {
  courseId: string;
  courseTitle: string;
  batchNames: string[];
  sessions: AttendanceHistoryEntryDto[];
  attendance: {
    sessionsHeld: number;
    present: number;
    absent: number;
    excused: number;
    notMarked: number;
    attendancePercent: number | null;
  };
}

export interface CourseClassWorkSummaryDto {
  id: string;
  title: string;
  dueDate: string | null;
  maxScore: number;
  submittedCount: number;
  gradedCount: number;
  pendingGradingCount: number;
}

export interface CourseActivitySessionDto {
  session: CourseSessionDto;
  attendance: {
    present: number;
    absent: number;
    excused: number;
    records: {
      studentId: string;
      studentName: string;
      studentEmail: string;
      status: AttendanceStatus;
      markedAt: string;
    }[];
  };
  classWorks: CourseClassWorkSummaryDto[];
}

export interface CourseClassActivityDto {
  courseId: string;
  courseTitle: string;
  sessions: CourseActivitySessionDto[];
  scheduledClasses: number;
  completedClasses: number;
  classWorksPublished: number;
  classWorkSubmissions: number;
  classWorksToGrade: number;
}

export interface CourseClassActivitySummaryDto {
  courses: CourseClassActivityDto[];
  scheduledClasses: number;
  completedClasses: number;
  classWorksPublished: number;
  classWorkSubmissions: number;
  classWorksToGrade: number;
}
