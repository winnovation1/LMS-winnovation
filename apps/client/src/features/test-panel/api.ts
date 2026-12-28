import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../../lib/apiClient';

export type TestStatus = 'draft' | 'published';
export type QuestionType = 'single_choice' | 'multiple_choice' | 'short_answer';

export interface TestPanelQuestion {
  id: string;
  prompt: string;
  type: QuestionType;
  options: string[] | null;
  correctAnswer: string | string[] | null;
  explanation: string | null;
  points: number;
  position: number;
  mediaUrls: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TestPanelTest {
  id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  durationMinutes: number;
  status: TestStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; email: string };
  questions?: TestPanelQuestion[];
  _count?: { questions: number };
}

export interface TestSummary {
  totalTests: number;
  draftTests: number;
  publishedTests: number;
  totalQuestions: number;
}

export interface TestInput {
  title: string;
  description: string;
  instructions: string;
  durationMinutes: number;
}

export interface QuestionInput {
  prompt: string;
  type: QuestionType;
  options?: string[];
  correctAnswer?: string | string[];
  explanation: string;
  points: number;
  mediaUrls?: string[];
}

const rootKey = ['test-panel'] as const;

export function useTestPanelSummary() {
  return useQuery({
    queryKey: [...rootKey, 'summary'],
    queryFn: () => apiRequest<{ summary: TestSummary }>('/api/test-panel/summary').then((r) => r.summary),
  });
}

export function useTestPanelTests() {
  return useQuery({
    queryKey: [...rootKey, 'tests'],
    queryFn: () => apiRequest<{ tests: TestPanelTest[] }>('/api/test-panel/tests').then((r) => r.tests),
  });
}

export function useTestPanelTest(testId: string | undefined) {
  return useQuery({
    queryKey: [...rootKey, 'tests', testId],
    queryFn: () => apiRequest<{ test: TestPanelTest }>(`/api/test-panel/tests/${testId}`).then((r) => r.test),
    enabled: Boolean(testId),
  });
}

function useInvalidateTestPanel() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: rootKey });
}

export function useCreateTest() {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (input: TestInput) => apiRequest<{ test: TestPanelTest }>('/api/test-panel/tests', { method: 'POST', body: input }).then((r) => r.test),
    onSuccess: invalidate,
  });
}

export function useUpdateTest(testId: string) {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (input: Partial<TestInput>) => apiRequest<{ test: TestPanelTest }>(`/api/test-panel/tests/${testId}`, { method: 'PATCH', body: input }).then((r) => r.test),
    onSuccess: invalidate,
  });
}

export function useDeleteTest() {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (testId: string) => apiRequest<void>(`/api/test-panel/tests/${testId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function usePublishTest(testId: string, action: 'publish' | 'unpublish') {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: () => apiRequest<{ test: TestPanelTest }>(`/api/test-panel/tests/${testId}/${action}`, { method: 'POST' }).then((r) => r.test),
    onSuccess: invalidate,
  });
}


export function useUpdateQuestion(testId: string, questionId: string) {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (input: QuestionInput) => apiRequest<{ question: TestPanelQuestion }>(`/api/test-panel/tests/${testId}/questions/${questionId}`, { method: 'PATCH', body: input }).then((r) => r.question),
    onSuccess: invalidate,
  });
}

export function useBulkCreateQuestions(testId: string) {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (questions: QuestionInput[]) => apiRequest<{ questions: TestPanelQuestion[] }>(`/api/test-panel/tests/${testId}/questions/bulk`, { method: 'POST', body: { questions } }).then((r) => r.questions),
    onSuccess: invalidate,
  });
}
export interface GenerateTestPanelQuestionsInput {
  topic: string;
  count: number;
  type: QuestionType;
}

export function useGenerateTestPanelQuestions(testId: string) {
  return useMutation({
    mutationFn: (input: GenerateTestPanelQuestionsInput) => apiRequest<{ questions: QuestionInput[] }>(`/api/test-panel/tests/${testId}/questions/generate`, { method: 'POST', body: input }).then((r) => r.questions),
  });
}

export async function uploadTestPanelMedia(file: File): Promise<string> {
  const maxBytes = 10 * 1024 * 1024;
  if (file.size > maxBytes) throw new Error('Images must be 10 MB or smaller');
  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the image file'));
    reader.readAsDataURL(file);
  });
  const response = await apiRequest<{ file: { url: string } }>('/api/uploads', {
    method: 'POST', body: { fileName: file.name, dataBase64, folder: 'test-panel' },
  });
  return response.file.url;
}

export function useDeleteQuestion(testId: string) {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (questionId: string) => apiRequest<void>(`/api/test-panel/tests/${testId}/questions/${questionId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export type InvitationStatus = 'invited' | 'accepted' | 'expired' | 'revoked';
export type InvitationEmailStatus = 'pending' | 'sent' | 'failed';

export interface TestPanelAssignment {
  id: string;
  testId: string;
  candidateName: string;
  candidateEmail: string;
  status: InvitationStatus;
  emailStatus: InvitationEmailStatus;
  sentAt: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  lastEmailError: string | null;
  createdAt: string;
  updatedAt: string;
  test: Pick<TestPanelTest, 'id' | 'title' | 'description' | 'durationMinutes' | 'status'>;
  createdBy: { id: string; email: string };
}

export interface CreateInvitationInput {
  testId: string;
  candidateName: string;
  candidateEmail: string;
  expiresInDays: number;
}

export interface PublicTestInvitation {
  candidateName: string;
  candidateEmailMasked: string;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  test: {
    title: string;
    description: string | null;
    instructions: string | null;
    durationMinutes: number;
    questionCount: number;
  };
}

export function useTestPanelAssignments() {
  return useQuery({
    queryKey: [...rootKey, 'assignments'],
    queryFn: () => apiRequest<{ assignments: TestPanelAssignment[] }>('/api/test-panel/assignments').then((r) => r.assignments),
  });
}

export function useCreateTestPanelInvitation() {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (input: CreateInvitationInput) => apiRequest<{ assignment: TestPanelAssignment }>('/api/test-panel/assignments', { method: 'POST', body: input }).then((r) => r.assignment),
    onSuccess: invalidate,
  });
}

export function useResendTestPanelInvitation() {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (assignmentId: string) => apiRequest<{ assignment: TestPanelAssignment }>(`/api/test-panel/assignments/${assignmentId}/resend`, { method: 'POST' }).then((r) => r.assignment),
    onSuccess: invalidate,
  });
}

export function useRevokeTestPanelInvitation() {
  const invalidate = useInvalidateTestPanel();
  return useMutation({
    mutationFn: (assignmentId: string) => apiRequest<void>(`/api/test-panel/assignments/${assignmentId}/revoke`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export async function getPublicTestInvitation(token: string): Promise<PublicTestInvitation> {
  const response = await apiRequest<{ invitation: PublicTestInvitation }>(`/api/test-panel/public/invitations/${encodeURIComponent(token)}`);
  return response.invitation;
}

export async function acceptPublicTestInvitation(token: string): Promise<PublicTestInvitation> {
  const response = await apiRequest<{ invitation: PublicTestInvitation }>(`/api/test-panel/public/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST' });
  return response.invitation;
}


export interface PublicAttemptQuestion {
  id: string; prompt: string; type: QuestionType; options: string[] | null;
  points: number; position: number; mediaUrls: string[];
}
export interface PublicTestAttempt {
  attempt: {
    id: string; status: 'in_progress' | 'submitted' | 'expired';
    startedAt: string; deadlineAt: string; submittedAt: string | null;
    answers: { questionId: string; answer: string | string[]; savedAt: string }[];
  };
  test: { title: string; durationMinutes: number; questions: PublicAttemptQuestion[] };
}
export const startPublicTestAttempt = (token: string) =>
  apiRequest<PublicTestAttempt>(`/api/test-panel/public/invitations/${encodeURIComponent(token)}/attempt`, { method: 'POST' });
export const getPublicTestAttempt = (token: string) =>
  apiRequest<PublicTestAttempt>(`/api/test-panel/public/invitations/${encodeURIComponent(token)}/attempt`);
export const savePublicTestAnswer = (token: string, questionId: string, answer: string | string[]) =>
  apiRequest<{ saved: boolean }>(`/api/test-panel/public/invitations/${encodeURIComponent(token)}/attempt/answers/${encodeURIComponent(questionId)}`, { method: 'PUT', body: { answer } });
export const submitPublicTestAttempt = (token: string) =>
  apiRequest<PublicTestAttempt>(`/api/test-panel/public/invitations/${encodeURIComponent(token)}/attempt/submit`, { method: 'POST' });

export interface TestPanelInternalAttemptSummary {
  id: string;
  status: 'in_progress' | 'submitted' | 'expired';
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
}

export interface TestPanelInternalAssignment {
  id: string;
  testId: string;
  cohortId: string;
  createdAt: string;
  updatedAt: string;
  test: Pick<
    TestPanelTest,
    'id' | 'title' | 'description' | 'durationMinutes'
  >;
  cohort: {
    id: string;
    name: string;
    courseId: string | null;
  };
  attempts: TestPanelInternalAttemptSummary[];
}

export interface CreateInternalAssignmentInput {
  testId: string;
  cohortId: string;
}

export function useTestPanelInternalAssignments() {
  return useQuery({
    queryKey: [...rootKey, 'internal-assignments'],
    queryFn: () =>
      apiRequest<{ assignments: TestPanelInternalAssignment[] }>(
        '/api/test-panel/internal-assignments'
      ).then((response) => response.assignments),
  });
}

export function useCreateTestPanelInternalAssignment() {
  const invalidate = useInvalidateTestPanel();

  return useMutation({
    mutationFn: (input: CreateInternalAssignmentInput) =>
      apiRequest<{ assignment: TestPanelInternalAssignment }>(
        '/api/test-panel/internal-assignments',
        {
          method: 'POST',
          body: input,
        }
      ).then((response) => response.assignment),
    onSuccess: invalidate,
  });
}
