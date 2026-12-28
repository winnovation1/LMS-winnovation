import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CourseAdminCourseDto,
  CourseAdminDashboardStatsDto,
  CourseAdminProfileDto,
  CourseDto,
  CourseClassActivitySummaryDto,
  CourseStatus,
  TrainerOptionDto,
  CourseSessionDto,
  CohortMembershipResultDto,
} from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';
import type { CreateCourseInput, UpdateCourseInput } from './types';

const MY_COURSES_KEY = ['course-admin', 'my-courses'];
export const COURSE_ADMIN_DASHBOARD_STATS_KEY = ['course-admin', 'dashboard-stats'] as const;

export function useCourseAdminDashboardStats() {
  return useQuery({
    queryKey: COURSE_ADMIN_DASHBOARD_STATS_KEY,
    queryFn: () =>
      apiRequest<{ stats: CourseAdminDashboardStatsDto }>('/api/courses/dashboard-stats').then((r) => r.stats),
  });
}

export function useCourseAdminSessions(courseId: string | undefined) {
  return useQuery({
    queryKey: ['course-admin', 'sessions', courseId],
    queryFn: () => apiRequest<{ sessions: CourseSessionDto[] }>(`/api/courses/${courseId}/sessions`).then((r) => r.sessions),
    enabled: Boolean(courseId),
  });
}

function useInvalidateScheduledClasses() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['course-admin', 'sessions'] });
    void queryClient.invalidateQueries({ queryKey: COURSE_ADMIN_DASHBOARD_STATS_KEY });
    void queryClient.invalidateQueries({ queryKey: ['trainer'] });
    void queryClient.invalidateQueries({ queryKey: ['student', 'classroom'] });
    void queryClient.invalidateQueries({ queryKey: ['student', 'calendar-entries'] });
    void queryClient.invalidateQueries({ queryKey: ['class-activity'] });
    void queryClient.invalidateQueries({ queryKey: ['college'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };
}

export interface CourseAdminSessionInput {
  title: string;
  topic?: string;
  description?: string;
  instructions?: string;
  cohortId: string;
  trainerId: string;
  scheduledDate: string;
  endsAt: string;
  mode: 'live_online';
  meetingPlatform: 'google_meet' | 'zoom' | 'microsoft_teams' | 'other';
  meetingLink: string;
}

export interface CourseAdminEnrollmentInput {
  courseId: string;
  collegeId?: string;
  batchId?: string | null;
  studentIds?: string[];
  rows?: { name?: string; email: string }[];
  createMissing?: boolean;
}

export function useCourseAdminEnrollment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CourseAdminEnrollmentInput) =>
      apiRequest<{ result: CohortMembershipResultDto }>('/api/enrollments/course-admin', { method: 'POST', body: input }).then((response) => response.result),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['course-admin'] });
      void queryClient.invalidateQueries({ queryKey: ['batches'] });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      void queryClient.invalidateQueries({ queryKey: ['college'] });
      void queryClient.invalidateQueries({ queryKey: ['mentor'] });
      void queryClient.invalidateQueries({ queryKey: ['trainer'] });
      void queryClient.invalidateQueries({ queryKey: ['student'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useCreateCourseAdminSession(courseId: string) {
  const invalidate = useInvalidateScheduledClasses();
  return useMutation({
    mutationFn: (input: CourseAdminSessionInput) => apiRequest(`/api/courses/${courseId}/sessions`, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateCourseAdminSession() {
  const invalidate = useInvalidateScheduledClasses();
  return useMutation({
    mutationFn: (input: { id: string } & Partial<CourseAdminSessionInput> & { status?: 'cancelled'; cancelReason?: string }) => {
      const { id, ...body } = input;
      return apiRequest(`/api/sessions/${id}`, { method: 'PATCH', body });
    },
    onSuccess: invalidate,
  });
}

export function useMyCourses() {
  return useQuery({
    queryKey: MY_COURSES_KEY,
    queryFn: () =>
      apiRequest<{ courses: CourseAdminCourseDto[] }>('/api/courses/mine').then((r) => r.courses),
  });
}

export function useCourseClassActivity(courseId?: string) {
  const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
  return useQuery({
    queryKey: ['class-activity', courseId ?? 'managed'],
    queryFn: () =>
      apiRequest<{ activity: CourseClassActivitySummaryDto }>(
        `/api/courses/class-activity${query}`
      ).then((r) => r.activity),
  });
}

const PROFILE_KEY = ['course-admin', 'profile'];

export function useCourseAdminProfile(enabled = true) {
  return useQuery({
    queryKey: PROFILE_KEY,
    queryFn: () =>
      apiRequest<{ profile: CourseAdminProfileDto }>('/api/course-admin-profile/mine').then(
        (r) => r.profile
      ),
    enabled,
  });
}

export function useUpdateCourseAdminProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; department: string }) =>
      apiRequest<{ profile: CourseAdminProfileDto }>('/api/course-admin-profile/mine', {
        method: 'PATCH',
        body: input,
      }).then((r) => r.profile),
    onSuccess: (profile) => queryClient.setQueryData(PROFILE_KEY, profile),
  });
}

export function useAssignableTrainers(enabled = true) {
  return useQuery({
    queryKey: ['course-admin', 'trainers'],
    queryFn: () =>
      apiRequest<{ trainers: TrainerOptionDto[] }>('/api/courses/trainers').then((r) => r.trainers),
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function useCourse(courseId: string | undefined) {
  return useQuery({
    queryKey: ['course-admin', 'course', courseId],
    queryFn: () =>
      apiRequest<{ course: CourseDto }>(`/api/courses/${courseId}/manage`).then((r) => r.course),
    enabled: Boolean(courseId),
    // 403/404 won't fix themselves on retry.
    retry: false,
  });
}

export function useCreateCourse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCourseInput) =>
      apiRequest<{ course: CourseDto }>('/api/courses', { method: 'POST', body: input }).then(
        (r) => r.course
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MY_COURSES_KEY });
      void queryClient.invalidateQueries({ queryKey: COURSE_ADMIN_DASHBOARD_STATS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['trainer'] });
    },
  });
}

export function useUpdateCourse(courseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateCourseInput) =>
      apiRequest<{ course: CourseDto }>(`/api/courses/${courseId}`, {
        method: 'PATCH',
        body: input,
      }).then((r) => r.course),
    onSuccess: (course) => {
      void queryClient.invalidateQueries({ queryKey: MY_COURSES_KEY });
      void queryClient.invalidateQueries({ queryKey: COURSE_ADMIN_DASHBOARD_STATS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['trainer'] });
      queryClient.setQueryData(['course-admin', 'course', courseId], course);
    },
  });
}

export function useDeleteCourse(courseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<void>(`/api/courses/${courseId}`, { method: 'DELETE' }),
    // The editor navigates away on success; the cached course entry is left
    // alone so the still-mounted editor doesn't refetch and flash a 404.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MY_COURSES_KEY });
      void queryClient.invalidateQueries({ queryKey: COURSE_ADMIN_DASHBOARD_STATS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['trainer'] });
    },
  });
}

export function useUpdateCourseStatus(courseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status: CourseStatus) =>
      apiRequest<{ course: CourseDto }>(`/api/courses/${courseId}/status`, {
        method: 'PATCH',
        body: { status },
      }).then((r) => r.course),
    onSuccess: (course) => {
      void queryClient.invalidateQueries({ queryKey: MY_COURSES_KEY });
      void queryClient.invalidateQueries({ queryKey: COURSE_ADMIN_DASHBOARD_STATS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['trainer'] });
      queryClient.setQueryData(['course-admin', 'course', courseId], course);
    },
  });
}
