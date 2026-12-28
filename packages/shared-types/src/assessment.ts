export type AssessmentType = 'quiz' | 'exam' | 'assignment';
export type SubmissionStatus = 'submitted' | 'graded';

export interface QuizQuestionDto {
  prompt: string;
  options: string[];
  correctOption?: number;
}

export interface AssessmentDto {
  id: string;
  courseId: string;
  courseSessionId: string | null;
  cohortId: string | null;
  sessionId: string | null;
  topic: string | null;
  title: string;
  type: AssessmentType;
  instructions: string | null;
  maxScore: number;
  attachmentUrl: string | null;
  quizQuestions: QuizQuestionDto[] | null;
  scheduledDate: string;
  dueDate: string | null;
}

export interface ClassQuizQuestionInput {
  prompt: string;
  options: [string, string, string, string];
  correctOption: number;
}

export interface StudentQuizQuestionDto {
  id: string;
  position: number;
  prompt: string;
  options: string[];
}

export interface AssessmentSubmissionDto {
  id: string;
  assessmentId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  responseUrl: string | null;
  notes: string | null;
  quizAnswers: number[] | null;
  status: SubmissionStatus;
  score: number | null;
  feedback: string | null;
  submittedAt: string;
  gradedAt: string | null;
}

/** Trainer / course admin view of an assessment with submission counts. */
export interface ManagedAssessmentDto extends AssessmentDto {
  courseTitle: string;
  cohortName: string | null;
  courseSessionTitle: string | null;
  courseSessionDayNumber: number | null;
  /** Published from a finished class: students were notified, so no edit or delete. */
  locked: boolean;
  /** Students who can submit (active/completed enrollments, or batch members). */
  eligibleCount: number;
  submittedCount: number;
  gradedCount: number;
  pendingGradingCount: number;
}

/** Student view: an assessment plus their own submission, if any. */
export interface StudentAssessmentDto extends AssessmentDto {
  courseTitle: string;
  cohortName: string | null;
  courseSessionTitle: string | null;
  submission: AssessmentSubmissionDto | null;
  questions: StudentQuizQuestionDto[] | null;
}
