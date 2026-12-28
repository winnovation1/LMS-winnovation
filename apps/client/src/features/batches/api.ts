import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminCourseRowDto,
  AssessmentDto,
  AssessmentSubmissionDto,
  ClassResourceDto,
  ClassResourceType,
  CohortDetailDto,
  CohortDto,
  CohortMemberImportRow,
  CohortMembershipResultDto,
  CohortOptionsDto,
  CohortStatus,
  CollegeDto,
  CreatePersonResultDto,
  ManagedAssessmentDto,
  PersonRowDto,
  StudentAssessmentDto,
  StudentCourseClassroomDto,
  UploadedFileDto,
} from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';

// ---------------------------------------------------------------------------
// Batches (stored as cohorts)
// ---------------------------------------------------------------------------

export const BATCHES_KEY = ['batches'] as const;

export function useBatches(params: { collegeId?: string; courseId?: string } = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter((e): e is [string, string] => Boolean(e[1]))
  ).toString();
  return useQuery({
    queryKey: [...BATCHES_KEY, 'list', params],
    queryFn: () =>
      apiRequest<{ cohorts: CohortDto[] }>(`/api/cohorts${qs ? `?${qs}` : ''}`).then(
        (r) => r.cohorts
      ),
  });
}

export function useMyClassroom() {
  return useQuery({
    queryKey: ['student', 'classroom'],
    queryFn: () =>
      apiRequest<{ courses: StudentCourseClassroomDto[] }>('/api/students/me/classroom').then(
        (r) => r.courses
      ),
  });
}

export function useBatch(id: string | null | undefined) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'detail', id],
    queryFn: () => apiRequest<{ cohort: CohortDetailDto }>(`/api/cohorts/${id}`).then((r) => r.cohort),
    enabled: Boolean(id),
  });
}

export function useBatchMentorOptions(batchId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'mentor-options', batchId],
    queryFn: () =>
      apiRequest<{ mentors: { id: string; name: string; email: string }[] }>(
        `/api/cohorts/${batchId}/mentor-candidates`
      ).then((r) => r.mentors),
    enabled: Boolean(batchId && enabled),
  });
}

export function useAssignBatchMentor(batchId: string) {
  const invalidate = useInvalidateBatches();
  return useMutation({
    mutationFn: (mentorId: string | null) =>
      apiRequest<{ cohort: CohortDto }>(`/api/cohorts/${batchId}/mentor`, {
        method: 'PATCH',
        body: { mentorId },
      }).then((r) => r.cohort),
    onSuccess: invalidate,
  });
}

export function useBatchOptions(collegeId?: string, enabled = true) {
  const query = collegeId ? `?collegeId=${encodeURIComponent(collegeId)}` : '';
  return useQuery({
    queryKey: ['batches', 'options', collegeId ?? null],
    queryFn: () =>
      apiRequest<{ options: CohortOptionsDto }>(`/api/cohorts/options${query}`).then(
        (response) => response.options
      ),
    enabled,
  });
}

export interface BatchFormValues {
  name: string;
  description?: string | null;
  collegeId: string;
  courseId?: string | null;
  trainerId?: string | null;
  mentorId?: string | null;
  startDate: string;
  endDate: string;
  status?: CohortStatus;
  studentIds?: string[];
}

function useInvalidateBatches() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: BATCHES_KEY });
    void queryClient.invalidateQueries({ queryKey: ['course-admin', 'dashboard-stats'] });
    void queryClient.invalidateQueries({ queryKey: ['admin'] });
    void queryClient.invalidateQueries({ queryKey: ['people'] });
    void queryClient.invalidateQueries({ queryKey: ['college'] });
    void queryClient.invalidateQueries({ queryKey: ['mentor'] });
    void queryClient.invalidateQueries({ queryKey: ['student', 'classroom'] });
    void queryClient.invalidateQueries({ queryKey: ['student', 'calendar-entries'] });
    void queryClient.invalidateQueries({ queryKey: ['student', 'courses'] });
    void queryClient.invalidateQueries({ queryKey: ['student', 'enrollments'] });
    void queryClient.invalidateQueries({ queryKey: ['trainer'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };
}

export function useCreateBatch() {
  const invalidate = useInvalidateBatches();
  return useMutation({
    mutationFn: (input: BatchFormValues) =>
      apiRequest<{ cohort: CohortDto }>('/api/cohorts', { method: 'POST', body: input }).then(
        (r) => r.cohort
      ),
    onSuccess: invalidate,
  });
}

export function useUpdateBatch() {
  const invalidate = useInvalidateBatches();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<BatchFormValues> & { id: string }) =>
      apiRequest<{ cohort: CohortDto }>(`/api/cohorts/${id}`, { method: 'PATCH', body: input }).then(
        (r) => r.cohort
      ),
    onSuccess: invalidate,
  });
}

export function useDeleteBatch() {
  const invalidate = useInvalidateBatches();
  return useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/api/cohorts/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useAdvanceBatchPhase() {
  const invalidate = useInvalidateBatches();
  return useMutation({
    mutationFn: (input: { id: string; phase: 'bootcamp' | 'citadel' }) =>
      apiRequest(`/api/cohorts/${input.id}/phase`, { method: 'PATCH', body: { phase: input.phase } }),
    onSuccess: invalidate,
  });
}

export function useAddBatchMembers(batchId: string) {
  const invalidate = useInvalidateBatches();
  return useMutation({
    mutationFn: (studentIds: string[]) =>
      apiRequest<{ result: CohortMembershipResultDto }>(`/api/cohorts/${batchId}/members`, {
        method: 'POST',
        body: { studentIds },
      }).then((r) => r.result),
    onSuccess: invalidate,
  });
}

export function useImportBatchMembers(batchId: string) {
  const invalidate = useInvalidateBatches();
  return useMutation({
    mutationFn: (input: { rows: CohortMemberImportRow[]; createMissing: boolean }) =>
      apiRequest<{ result: CohortMembershipResultDto }>(`/api/cohorts/${batchId}/members/import`, {
        method: 'POST',
        body: input,
      }).then((r) => r.result),
    onSuccess: invalidate,
  });
}

export function useRemoveBatchMember(batchId: string) {
  const invalidate = useInvalidateBatches();
  return useMutation({
    mutationFn: (studentId: string) =>
      apiRequest<void>(`/api/cohorts/${batchId}/members/${studentId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// Colleges, people and courses (Super Admin)
// ---------------------------------------------------------------------------

export function useColleges(enabled = true) {
  return useQuery({
    queryKey: ['colleges'],
    queryFn: () => apiRequest<{ colleges: CollegeDto[] }>('/api/colleges').then((r) => r.colleges),
    staleTime: 60_000,
    enabled,
  });
}

export function useCreateCollege() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; location?: string; partnerTier?: string }) =>
      apiRequest<{ college: CollegeDto }>('/api/colleges', { method: 'POST', body: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['colleges'] });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });
}

export type PeopleRole = 'student' | 'trainer' | 'mentor' | 'course_admin' | 'college_admin';

export function usePeople(role: PeopleRole, enabled = true) {
  return useQuery({
    queryKey: ['people', role],
    queryFn: () =>
      apiRequest<{ people: PersonRowDto[] }>(`/api/admin/people?role=${role}`).then((r) => r.people),
    enabled,
  });
}

export interface CreatePersonValues {
  name: string;
  email: string;
  role: PeopleRole;
  collegeId?: string | null;
  password?: string;
  domain?: string;
  skills?: string[];
  linkedIn?: string;
}

export function useCreatePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePersonValues) =>
      apiRequest<CreatePersonResultDto>('/api/admin/people', { method: 'POST', body: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['people'] });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });
}

export function useUpdatePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...input
    }: {
      id: string;
      name?: string;
      collegeId?: string;
      domain?: string | null;
      skills?: string[];
      linkedIn?: string | null;
    }) =>
      apiRequest<{ person: PersonRowDto }>(`/api/admin/people/${id}`, {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['people'] });
    },
  });
}

export function useSetUserStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; status: 'active' | 'suspended' }) =>
      apiRequest(`/api/admin/users/${input.id}/status`, {
        method: 'PATCH',
        body: { status: input.status },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['people'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}

export function useAdminCourses(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'courses'],
    queryFn: () =>
      apiRequest<{ courses: AdminCourseRowDto[] }>('/api/admin/courses').then((r) => r.courses),
    enabled,
  });
}

// ---------------------------------------------------------------------------
// Class resources
// ---------------------------------------------------------------------------

export function useClassResources(params: { courseId?: string; cohortId?: string } = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter((e): e is [string, string] => Boolean(e[1]))
  ).toString();
  return useQuery({
    queryKey: ['class-resources', params],
    queryFn: () =>
      apiRequest<{ resources: ClassResourceDto[] }>(
        `/api/class-resources${qs ? `?${qs}` : ''}`
      ).then((r) => r.resources),
  });
}

export function useCreateClassResource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      courseId: string;
      cohortId?: string | null;
      title: string;
      description?: string;
      type: ClassResourceType;
      url: string;
    }) =>
      apiRequest<{ resource: ClassResourceDto }>('/api/class-resources', {
        method: 'POST',
        body: input,
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['class-resources'] }),
  });
}

export function useDeleteClassResource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/api/class-resources/${id}`, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['class-resources'] }),
  });
}

export const MAX_UPLOAD_MB = 10;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

export function useUploadFile() {
  return useMutation({
    mutationFn: async (input: {
      file: File;
      folder?: 'class-resources' | 'assessments' | 'submissions';
      pdfOnly?: boolean;
    }) => {
      if (input.file.size > MAX_UPLOAD_MB * 1024 * 1024) {
        throw new Error(`Files must be ${MAX_UPLOAD_MB} MB or smaller`);
      }
      if (input.pdfOnly && !input.file.name.toLowerCase().endsWith('.pdf')) {
        throw new Error('Question paper must be a PDF file');
      }
      const dataBase64 = await readAsDataUrl(input.file);
      return apiRequest<{ file: UploadedFileDto }>('/api/uploads', {
        method: 'POST',
        body: {
          fileName: input.file.name,
          dataBase64,
          folder: input.folder ?? 'class-resources',
          pdfOnly: input.pdfOnly ?? false,
        },
      }).then((r) => r.file);
    },
  });
}

// ---------------------------------------------------------------------------
// Assessments
// ---------------------------------------------------------------------------

export function useManagedAssessments(enabled = true) {
  return useQuery({
    queryKey: ['assessments', 'managed'],
    queryFn: () =>
      apiRequest<{ assessments: ManagedAssessmentDto[] }>('/api/assessments/managed').then(
        (r) => r.assessments
      ),
    enabled,
  });
}

export function useMyAssessments() {
  return useQuery({
    queryKey: ['assessments', 'mine'],
    queryFn: () =>
      apiRequest<{ assessments: StudentAssessmentDto[] }>('/api/assessments/mine').then(
        (r) => r.assessments
      ),
  });
}

export function useAssessmentSubmissions(assessmentId: string | null) {
  return useQuery({
    queryKey: ['assessments', 'submissions', assessmentId],
    queryFn: () =>
      apiRequest<{ submissions: AssessmentSubmissionDto[] }>(
        `/api/assessments/${assessmentId}/submissions`
      ).then((r) => r.submissions),
    enabled: Boolean(assessmentId),
  });
}

export interface AssessmentFormValues {
  title: string;
  type: 'quiz' | 'exam' | 'assignment';
  scheduledDate: string;
  sessionId?: string | null;
  topic?: string | null;
  dueDate?: string | null;
  instructions?: string | null;
  maxScore: number;
  attachmentUrl?: string | null;
  cohortId?: string | null;
  quizQuestions?: { prompt: string; options: string[]; correctOption: number }[] | null;
  courseSessionId?: string | null;
}

function useInvalidateAssessments() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['assessments'] });
    void queryClient.invalidateQueries({ queryKey: ['course-admin', 'dashboard-stats'] });
    void queryClient.invalidateQueries({ queryKey: ['trainer'] });
    void queryClient.invalidateQueries({ queryKey: ['class-activity'] });
    void queryClient.invalidateQueries({ queryKey: ['college'] });
  };
}

export function useCreateAssessmentFor() {
  const invalidate = useInvalidateAssessments();
  return useMutation({
    mutationFn: ({ courseId, ...input }: AssessmentFormValues & { courseId: string }) =>
      apiRequest<{ assessment: AssessmentDto }>(`/api/courses/${courseId}/assessments`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: invalidate,
  });
}

export function useUpdateAssessment() {
  const invalidate = useInvalidateAssessments();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<AssessmentFormValues> & { id: string }) =>
      apiRequest<{ assessment: AssessmentDto }>(`/api/assessments/${id}`, {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteAssessment() {
  const invalidate = useInvalidateAssessments();
  return useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/api/assessments/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useSubmitAssessment() {
  const invalidate = useInvalidateAssessments();
  return useMutation({
    mutationFn: (input: {
      assessmentId: string;
      responseUrl?: string | null;
      notes?: string | null;
      answers?: number[];
    }) =>
      apiRequest<{ submission: AssessmentSubmissionDto }>(
        `/api/assessments/${input.assessmentId}/submissions`,
        {
          method: 'POST',
          body: {
            responseUrl: input.responseUrl,
            notes: input.notes,
            answers: input.answers,
          },
        }
      ),
    onSuccess: invalidate,
  });
}

export function useGradeSubmission() {
  const invalidate = useInvalidateAssessments();
  return useMutation({
    mutationFn: (input: {
      assessmentId: string;
      submissionId: string;
      score: number;
      feedback?: string | null;
    }) =>
      apiRequest<{ submission: AssessmentSubmissionDto }>(
        `/api/assessments/${input.assessmentId}/submissions/${input.submissionId}`,
        { method: 'PATCH', body: { score: input.score, feedback: input.feedback } }
      ),
    onSuccess: invalidate,
  });
}
