
import {
  useMutation,
  useQuery,
  useQueries,
  useQueryClient,
} from '@tanstack/react-query';

import type {
  AssessmentDto,
  AssessmentType,
  ClassQuizQuestionInput,
  CertificateDto,
  CourseDto,
  CourseSessionDto,
  RosterEntryDto,
  TeamDto,
  AttendanceStatus,
  BulkEnrollmentConfirmDto,
  BulkEnrollmentPreviewDto,
  TrainerEnrollmentRequestDto,
} from '@forge-loom/shared-types';

import { apiRequest } from '../../lib/apiClient';

export interface SessionAttendanceRecord {
  studentId: string;
  status: AttendanceStatus;
  markedAt: string;
}

export interface TrainerCollegeStudent {
  id: string;
  email: string;
}

export type TrainerEnrollmentRequest = TrainerEnrollmentRequestDto;

// Trainer's assigned teams
export function useMyTeams() {
  return useQuery({
    queryKey: ['trainer', 'teams'],
    queryFn: () =>
      apiRequest<{ teams: TeamDto[] }>('/api/teams').then(
        (r) => r.teams
      ),
  });
}

// Courses assigned to trainer
export function useTeachingCourses() {
  return useQuery({
    queryKey: ['trainer', 'teaching-courses'],
    queryFn: () =>
      apiRequest<{ courses: CourseDto[] }>('/api/courses/teaching').then(
        (r) => r.courses
      ),
  });
}

// Active students belonging to trainer's college
export function useCollegeStudents() {
  return useQuery({
    queryKey: ['trainer', 'college-students'],
    queryFn: () =>
      apiRequest<{ students: TrainerCollegeStudent[] }>(
        '/api/courses/students'
      ).then((r) => r.students),
  });
}

// Create trainer enrollment request for an existing student
export function useCreateTrainerEnrollmentRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      courseId,
      studentId,
    }: {
      courseId: string;
      studentId: string;
    }) =>
      apiRequest<{ request: TrainerEnrollmentRequest }>(
        `/api/courses/${courseId}/enrollment-requests`,
        {
          method: 'POST',
          body: { studentId },
        }
      ).then((r) => r.request),

    onSuccess: (_request, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['trainer', 'roster', variables.courseId],
      });

      void queryClient.invalidateQueries({
        queryKey: ['trainer', 'college-students'],
      });
    },
  });
}

export function usePreviewBulkEnrollmentRequests() {
  return useMutation({
    mutationFn: ({ courseId, file }: { courseId: string; file: File }) => {
      const formData = new FormData();
      formData.append('file', file);
      return apiRequest<BulkEnrollmentPreviewDto>(
        `/api/courses/${courseId}/enrollment-requests/bulk/preview`,
        {
          method: 'POST',
          body: formData,
        }
      );
    },
  });
}

export function useConfirmBulkEnrollmentRequests() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      courseId,
      studentIds,
    }: {
      courseId: string;
      studentIds: string[];
    }) =>
      apiRequest<BulkEnrollmentConfirmDto>(
        `/api/courses/${courseId}/enrollment-requests/bulk/confirm`,
        {
          method: 'POST',
          body: { studentIds },
        }
      ),
    onSuccess: (_result, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['trainer', 'roster', variables.courseId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['trainer', 'college-students'],
      });
    },
  });
}

// Real Trainer dashboard data from database
export function useTrainerDashboardData() {
  const {
    data: courses,
    isLoading: coursesLoading,
  } = useTeachingCourses();

  const rosterQueries = useQueries({
    queries: (courses ?? []).map((course) => ({
      queryKey: ['trainer', 'roster', course.id],
      queryFn: () =>
        apiRequest<{ roster: RosterEntryDto[] }>(
          `/api/courses/${course.id}/roster`
        ).then((r) => r.roster),
    })),
  });

  const sessionQueries = useQueries({
    queries: (courses ?? []).map((course) => ({
      queryKey: ['trainer', 'sessions', course.id],
      queryFn: () =>
        apiRequest<{ sessions: CourseSessionDto[] }>(
          `/api/courses/${course.id}/sessions`
        ).then((r) => r.sessions),
    })),
  });

  const students = (courses ?? []).flatMap((course, index) =>
    (rosterQueries[index]?.data ?? []).map((student) => ({
      id: `${course.id}-${student.studentId}`,
      studentId: student.studentId,
      email: student.email,
      course: course.title,
      enrollmentStatus: student.enrollmentStatus,
    }))
  );

  const uniqueStudentIds = new Set(
    students.map((student) => student.studentId)
  );

  const today = new Date().toDateString();

  const sessionsToday = sessionQueries.reduce((total, query) => {
    return (
      total +
      (query.data ?? []).filter(
        (session) =>
          new Date(session.scheduledDate).toDateString() === today &&
          session.status === 'scheduled'
      ).length
    );
  }, 0);

  return {
    courses: courses ?? [],
    students,
    stats: {
      studentsAssigned: uniqueStudentIds.size,
      coursesTeaching: courses?.length ?? 0,
      sessionsToday,
    },
    isLoading:
      coursesLoading ||
      rosterQueries.some((query) => query.isLoading) ||
      sessionQueries.some((query) => query.isLoading),
  };
}

// Course sessions
export function useCourseSessions(courseId: string | undefined) {
  return useQuery({
    queryKey: ['trainer', 'sessions', courseId],
    queryFn: () =>
      apiRequest<{ sessions: CourseSessionDto[] }>(
        `/api/courses/${courseId}/sessions`
      ).then((r) => r.sessions),
    enabled: Boolean(courseId),
  });
}

// Course student roster
export function useRoster(courseId: string | undefined) {
  return useQuery({
    queryKey: ['trainer', 'roster', courseId],
    queryFn: () =>
      apiRequest<{ roster: RosterEntryDto[] }>(
        `/api/courses/${courseId}/roster`
      ).then((r) => r.roster),
    enabled: Boolean(courseId),
  });
}

// Saved attendance records
export function useSessionAttendance(sessionId: string | undefined) {
  return useQuery({
    queryKey: ['trainer', 'attendance', sessionId],
    queryFn: () =>
      apiRequest<{ records: SessionAttendanceRecord[] }>(
        `/api/sessions/${sessionId}/attendance`
      ).then((r) => r.records),
    enabled: Boolean(sessionId),
  });
}

// Update session
export function useUpdateSession(courseId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      sessionId,
      status,
      cancelReason,
    }: {
      sessionId: string;
      status: 'completed' | 'cancelled';
      cancelReason?: string;
    }) =>
      apiRequest<{ session: CourseSessionDto }>(
        `/api/sessions/${sessionId}`,
        {
          method: 'PATCH',
          body: { status, cancelReason },
        }
      ).then((r) => r.session),

    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['trainer', 'sessions', courseId] });
      // Attendance is what offline completion shows in the roster.
      void queryClient.invalidateQueries({ queryKey: ['trainer', 'roster', courseId] });
    },
  });
}

// Course assessments
export function useCourseAssessments(courseId: string | undefined) {
  return useQuery({
    queryKey: ['course', 'assessments', courseId],
    queryFn: () =>
      apiRequest<{ assessments: AssessmentDto[] }>(
        `/api/courses/${courseId}/assessments`
      ).then((r) => r.assessments),
    enabled: Boolean(courseId),
  });
}

// Create assessment
export function useCreateAssessment(courseId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      title: string;
      type: AssessmentType;
      scheduledDate: string;
    }) =>
      apiRequest<{ assessment: AssessmentDto }>(
        `/api/courses/${courseId}/assessments`,
        {
          method: 'POST',
          body: input,
        }
      ).then((r) => r.assessment),

    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['course', 'assessments', courseId],
      });
    },
  });
}

export function usePublishClassQuiz(courseId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      sessionId: string;
      title?: string;
      instructions?: string | null;
      questions: ClassQuizQuestionInput[];
    }) =>
      apiRequest<{ assessment: AssessmentDto }>(
        `/api/assessments/sessions/${input.sessionId}/daily-quiz`,
        {
          method: 'POST',
          body: {
            title: input.title,
            instructions: input.instructions,
            questions: input.questions,
          },
        }
      ).then((response) => response.assessment),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['course', 'assessments', courseId],
      });
      void queryClient.invalidateQueries({ queryKey: ['assessments'] });
    },
  });
}

// Issue certificate
export function useIssueCertificate(courseId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (enrollmentId: string) =>
      apiRequest<{ certificate: CertificateDto }>(`/api/enrollments/${enrollmentId}/certificate`, {
        method: 'POST',
        body: {},
      }).then((r) => r.certificate),
    // Settled, not just success: a 409 "already issued" means the roster on
    // screen is stale too.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['trainer', 'roster', courseId] });
    },
  });
}

// Mark attendance
export function useMarkAttendance(courseId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      sessionId,
      records,
    }: {
      sessionId: string;
      records: {
        studentId: string;
        status: AttendanceStatus;
      }[];
    }) =>
      apiRequest<{ session: CourseSessionDto }>(
        `/api/sessions/${sessionId}/attendance`,
        {
          method: 'POST',
          body: { records },
        }
      ).then((r) => r.session),

    onSuccess: (_session, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['trainer', 'sessions', courseId],
      });

      void queryClient.invalidateQueries({
        queryKey: ['trainer', 'attendance', variables.sessionId],
      });

      void queryClient.invalidateQueries({
        queryKey: ['trainer', 'roster', courseId],
      });
    },
  });
}
