import type { CohortPhase } from './cohort.js';
import type { AttendanceStatus, CourseSessionDto } from './session.js';

// No enum values were specified in the architecture doc for partnerTier —
// this three-tier scheme is a disclosed invention, not a spec'd contract.
export type CollegePartnerTier = 'bronze' | 'silver' | 'gold';

export interface CollegeDto {
  id: string;
  name: string;
  location?: string;
  partnerTier: CollegePartnerTier;
  createdAt: string;
}

export interface CollegeProgramDto {
  courseId: string;
  title: string;
  status: 'draft' | 'published' | 'archived';
  studentsEnrolled: number;
}

export interface CollegeFacultyMemberDto {
  userId: string;
  name: string;
  email: string;
  role: 'mentor' | 'trainer';
  workload: number;
}

export interface PartnerCollegeDto {
  id: string;
  name: string;
  studentCount: number;
  activePhase: CohortPhase | null;
  contactEmail: string | null;
}

// ---------------------------------------------------------------------------
// College Admin panel (all scoped to the admin's own college on the server)
// ---------------------------------------------------------------------------

export interface CollegeStudentCourseDto {
  courseId: string;
  title: string;
  deliveryMode: 'online' | 'offline';
  enrollmentStatus: 'active' | 'completed';
  progressPercent: number;
  modulesCompleted: number;
  modulesTotal: number;
  /** Offline courses with held sessions only; null = not recorded / online. */
  attendancePercent: number | null;
  isComplete: boolean;
}

export interface CollegeStudentRowDto {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'pending_verification' | 'suspended';
  domain: string | null;
  skills: string[];
  linkedIn: string | null;
  builderScore: number;
  mentorName: string | null;
  batches: { id: string; name: string }[];
  courses: CollegeStudentCourseDto[];
  certificatesIssued: number;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface CollegeStudentPageDto {
  students: CollegeStudentRowDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CollegeFacultyDetailDto {
  userId: string;
  name: string;
  email: string;
  role: 'mentor' | 'trainer';
  status: 'active' | 'pending_verification' | 'suspended';
  courses: { id: string; title: string }[];
  batches: { id: string; name: string }[];
  /** Trainer: distinct students taught (courses + batches) · Mentor: mentees. */
  studentCount: number;
  teams: number;
  lastLoginAt: string | null;
}

export interface CollegeCourseOverviewDto {
  courseId: string;
  title: string;
  description: string | null;
  durationHours: number;
  durationDays: number;
  deliveryMode: 'online' | 'offline';
  status: 'draft' | 'published' | 'archived';
  trainer: { id: string; name: string; email: string } | null;
  studentsEnrolled: number;
  completed: number;
  averageProgress: number;
  batches: number;
  totalClassesHeld: number;
}

export type CollegeAttendanceStatus = 'present' | 'absent' | 'excused' | 'not_marked';

export interface CollegeCourseAttendanceDetailDto {
  collegeName: string;
  course: {
    id: string;
    title: string;
    description: string | null;
    durationHours: number;
    durationDays: number;
    deliveryMode: 'online' | 'offline';
    status: 'draft' | 'published' | 'archived';
  };
  sessions: {
    id: string;
    dayNumber: number;
    title: string | null;
    scheduledDate: string;
  }[];
  studentsEnrolled: number;
  present: number;
  absent: number;
  excused: number;
  notMarked: number;
  attendancePercent: number | null;
  students: {
    studentId: string;
    name: string;
    email: string;
    enrolledAt: string;
    attendanceBySession: Record<string, CollegeAttendanceStatus>;
    present: number;
    absent: number;
    excused: number;
    notMarked: number;
    attendancePercent: number | null;
  }[];
}

export interface CollegeAttendanceStudentRowDto {
  studentId: string;
  name: string;
  email: string;
  courseId: string;
  courseTitle: string;
  present: number;
  absent: number;
  excused: number;
  sessionsHeld: number;
  /** present / (present + absent); null when nothing recorded yet. */
  attendancePercent: number | null;
}

export interface CollegeProgressRowDto {
  studentId: string;
  name: string;
  email: string;
  courseId: string;
  courseTitle: string;
  deliveryMode: 'online' | 'offline';
  enrolledAt: string;
  batchIds: string[];
  batchNames: string[];
  progressPercent: number;
  modulesCompleted: number;
  modulesTotal: number;
  isComplete: boolean;
  certificateIssued: boolean;
  attendancePresent: number;
  attendanceAbsent: number;
  attendanceExcused: number;
  attendancePercent: number | null;
  assignmentsSubmitted: number;
  assignmentsPending: number;
  assessmentsSubmitted: number;
  assessmentsTotal: number;
  averageAssessmentPercent: number | null;
  trainerName: string | null;
  mentorName: string | null;
}

export interface CollegeCertificateRowDto {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  courseId: string;
  courseTitle: string;
  issuedAt: string;
  verifyPath: string;
}

export interface CollegeAssignmentSummaryDto {
  courseId: string;
  assignmentCount: number;
  submittedCount: number;
  pendingCount: number;
}

export interface CollegeAssignmentStudentDto {
  studentId: string;
  name: string;
  email: string;
  submission: {
    id: string;
    status: 'submitted' | 'graded';
    score: number | null;
    feedback: string | null;
    responseUrl: string | null;
    notes: string | null;
    submittedAt: string;
    gradedAt: string | null;
  } | null;
}

export interface CollegeAssignmentDto {
  id: string;
  title: string;
  instructions: string | null;
  attachmentUrl: string | null;
  createdAt: string;
  dueDate: string | null;
  maxScore: number;
  cohortName: string | null;
  trainerName: string | null;
  assignedCount: number;
  submittedCount: number;
  pendingCount: number;
  gradedCount: number;
  pendingEvaluationCount: number;
  students: CollegeAssignmentStudentDto[];
}

export interface CollegeDashboardSummaryDto {
  students: number;
  batches: number;
  courses: number;
  faculty: number;
  pendingRequests: number;
  /** null when no attendance has been recorded for the college. */
  attendancePercent: number | null;
  averageProgress: number;
  certificatesIssued: number;
  scheduledClasses: number;
  completedClasses: number;
  classWorksPublished: number;
  classWorkSubmissions: number;
  classWorksToGrade: number;
}

export interface CollegeClassActivitySubmissionDto {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  responseUrl: string | null;
  notes: string | null;
  status: 'submitted' | 'graded';
  score: number | null;
  feedback: string | null;
  submittedAt: string;
  gradedAt: string | null;
}

export interface CollegeClassActivityDto {
  courseId: string;
  courseTitle: string;
  sessions: {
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
    classWorks: {
      id: string;
      title: string;
      instructions: string | null;
      attachmentUrl: string | null;
      dueDate: string | null;
      maxScore: number;
      submissions: CollegeClassActivitySubmissionDto[];
    }[];
  }[];
}
