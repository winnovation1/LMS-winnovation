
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
} from '@forge-loom/shared-types';

import { apiRequest } from '../../lib/apiClient';

export interface SessionAttendanceRecord {
  studentId: string;
  status: AttendanceStatus;
  markedAt: string;
}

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

// Real Trainer dashboard data from database
export function useTrainerDashboardData() {
  const {
    data: courses,
    isLoading: coursesLoading,
  } = useTeachingCourses();

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['trainer', 'dashboard-stats'],
    queryFn: () => apiRequest<{ stats: { studentsAssigned: number; coursesTeaching: number; sessionsToday: number; pendingGrading: number } }>(
      '/api/courses/trainer-dashboard-stats'
    ).then((response) => response.stats),
  });

  const rosterQueries = useQueries({
    queries: (courses ?? []).map((course) => ({
      queryKey: ['trainer', 'roster', course.id],
      queryFn: () =>
        apiRequest<{ roster: RosterEntryDto[] }>(
          `/api/courses/${course.id}/roster`
        ).then((r) => r.roster),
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

  return {
    courses: courses ?? [],
    students,
    stats: stats ?? { studentsAssigned: 0, coursesTeaching: 0, sessionsToday: 0, pendingGrading: 0 },
    isLoading:
      coursesLoading ||
      statsLoading || rosterQueries.some((query) => query.isLoading),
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
      scheduledDate,
      meetingLink,
    }: {
      sessionId: string;
      status?: 'completed' | 'cancelled';
      cancelReason?: string;
      scheduledDate?: string;
      meetingLink?: string | null;
    }) =>
      apiRequest<{ session: CourseSessionDto }>(
        `/api/sessions/${sessionId}`,
        {
          method: 'PATCH',
          body: { status, cancelReason, scheduledDate, meetingLink },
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
      sessionId?: string;
      topic?: string;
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
