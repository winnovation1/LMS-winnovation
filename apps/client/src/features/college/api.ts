import { keepPreviousData, useQuery } from '@tanstack/react-query';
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
  });
}

export function useCollegeClassActivity(filter: ReportFilter, enabled = true) {
  return useQuery({
    queryKey: ['college', 'attendance-activity', filter],
    queryFn: () =>
      apiRequest<{ courses: CollegeClassActivityDto[] }>(
        `/api/colleges/mine/attendance/activity${qs({ ...filter })}`
      ).then((r) => r.courses),
    enabled,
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
