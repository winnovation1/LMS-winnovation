import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CollegeAssignmentDto,
  CollegeAssignmentSummaryDto,
  CollegeAttendanceStudentRowDto,
  CollegeCertificateRowDto,
  CollegeClassActivityDto,
  CollegeCourseAttendanceDetailDto,
  CollegeCourseOverviewDto,
  CollegeDashboardSummaryDto,
  CollegeFacultyDetailDto,
  CollegeProgressRowDto,
  CollegeStudentPageDto,
} from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';

export interface ReportFilter {
  courseId?: string;
  batchId?: string;
}

function qs(params: Record<string, string | number | undefined>): string {
  const s = new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)])
  ).toString();
  return s ? `?${s}` : '';
}

export function useCollegeSummary() {
  return useQuery({
    queryKey: ['college', 'summary'],
    queryFn: () =>
      apiRequest<{ summary: CollegeDashboardSummaryDto }>('/api/colleges/mine/summary').then((r) => r.summary),
    refetchInterval: 15_000,
  });
}

export function useCollegeStudentsPage(params: ReportFilter & { q?: string; page: number; pageSize?: number }) {
  return useQuery({
    queryKey: ['college', 'students', params],
    queryFn: () =>
      apiRequest<CollegeStudentPageDto>(
        `/api/colleges/mine/students${qs({ ...params, pageSize: params.pageSize ?? 20 })}`
      ),
    placeholderData: keepPreviousData,
  });
}

export function useCollegeFacultyDetails() {
  return useQuery({
    queryKey: ['college', 'faculty-details'],
    queryFn: () =>
      apiRequest<{ faculty: CollegeFacultyDetailDto[] }>('/api/colleges/mine/faculty-details').then((r) => r.faculty),
  });
}

export function useCollegeCourses() {
  return useQuery({
    queryKey: ['college', 'courses'],
    queryFn: () =>
      apiRequest<{ courses: CollegeCourseOverviewDto[] }>('/api/colleges/mine/courses').then((r) => r.courses),
  });
}

export function useCollegeStudentAttendance(filter: ReportFilter) {
  return useQuery({
    queryKey: ['college', 'attendance-students', filter],
    queryFn: () =>
      apiRequest<{ rows: CollegeAttendanceStudentRowDto[] }>(
        `/api/colleges/mine/attendance/students${qs({ ...filter })}`
      ).then((r) => r.rows),
    refetchInterval: 15_000,
  });
}

export function useCollegeClassActivity(filter: ReportFilter, enabled = true) {
  return useQuery({
    queryKey: ['college', 'class-activity', filter],
    queryFn: () =>
      apiRequest<{ courses: CollegeClassActivityDto[] }>(
        `/api/colleges/mine/class-activity${qs({ ...filter })}`
      ).then((r) => r.courses),
    enabled,
    refetchInterval: 15_000,
  });
}

export function useCollegeCourseAttendanceDetails(courseId: string | null, filter: ReportFilter = {}) {
  return useQuery({
    queryKey: ['college', 'attendance-course-details', courseId, filter.batchId],
    queryFn: () => {
      if (!courseId) {
        throw new Error('A course is required to load attendance details.');
      }
      return apiRequest<{ report: CollegeCourseAttendanceDetailDto }>(
        `/api/colleges/mine/attendance/courses/${encodeURIComponent(courseId)}${qs({
          batchId: filter.batchId,
        })}`
      ).then((r) => r.report);
    },
    enabled: Boolean(courseId),
  });
}

export function useCollegeProgress(filter: ReportFilter, enabled = true) {
  return useQuery({
    queryKey: ['college', 'progress', filter],
    queryFn: () =>
      apiRequest<{ rows: CollegeProgressRowDto[] }>(`/api/colleges/mine/progress${qs({ ...filter })}`).then(
        (r) => r.rows
      ),
    enabled,
  });
}

export function useCollegeCertificates(filter: ReportFilter) {
  return useQuery({
    queryKey: ['college', 'certificates', filter],
    queryFn: () =>
      apiRequest<{ certificates: CollegeCertificateRowDto[] }>(
        `/api/colleges/mine/certificates${qs({ ...filter })}`
      ).then((r) => r.certificates),
  });
}

export function useCollegeAssignmentSummaries() {
  return useQuery({
    queryKey: ['college', 'assignment-summaries'],
    queryFn: () =>
      apiRequest<{ courses: CollegeAssignmentSummaryDto[] }>('/api/colleges/mine/assignments').then(
        (r) => r.courses
      ),
  });
}

export function useCollegeCourseAssignments(courseId: string | null) {
  return useQuery({
    queryKey: ['college', 'assignments', courseId],
    queryFn: () => {
      if (!courseId) throw new Error('A course is required to load assignments.');
      return apiRequest<{ assignments: CollegeAssignmentDto[] }>(
        `/api/colleges/mine/assignments/${encodeURIComponent(courseId)}`
      ).then((r) => r.assignments);
    },
    enabled: Boolean(courseId),
  });
}

export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'paid';

export interface CollegeRequestRow {
  id: string;
  status: RequestStatus;
  requestedAt: string;
  decidedAt: string | null;
  student: { id: string; email: string; studentProfile: { name: string } | null };
  trainer: { id: string; email: string };
  course: { id: string; title: string };
  reviewer: { id: string; email: string } | null;
}

export function useCollegeRequests(status: RequestStatus | 'all' = 'all') {
  return useQuery({
    queryKey: ['college', 'enrollment-requests', status],
    queryFn: () =>
      apiRequest<{ requests: CollegeRequestRow[] }>(
        `/api/colleges/mine/enrollment-requests${status === 'all' ? '' : `?status=${status}`}`
      ).then((r) => r.requests),
  });
}

/**
 * Approve / reject. Refreshes every college view the decision can change
 * (requests, summary, students, courses, progress, attendance, programs).
 */
export function useDecideRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { requestId: string; decision: 'approved' | 'rejected' }) =>
      apiRequest(`/api/colleges/mine/enrollment-requests/${input.requestId}/decision`, {
        method: 'POST',
        body: { decision: input.decision },
      }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['college'] });
    },
  });
}
