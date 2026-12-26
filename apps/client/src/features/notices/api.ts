import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NoticeCategory, NoticeDto, NoticePriority } from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';

const NOTICES_KEY = ['notices', 'mine'] as const;

export function useNoticeColleges(enabled = true) {
  return useQuery({
    queryKey: ['notices', 'trainer-colleges'],
    queryFn: () => apiRequest<{ colleges: { id: string; name: string }[] }>('/api/notices/colleges').then((r) => r.colleges),
    enabled,
  });
}

export function useMyNotices() {
  return useQuery({
    queryKey: NOTICES_KEY,
    queryFn: () => apiRequest<{ notices: NoticeDto[] }>('/api/notices/mine').then((r) => r.notices),
    refetchInterval: 30_000,
  });
}

export function useNotice(id: string | undefined) {
  return useQuery({
    queryKey: ['notices', 'detail', id],
    queryFn: () => apiRequest<{ notice: NoticeDto }>(`/api/notices/${id}`).then((r) => r.notice),
    enabled: Boolean(id),
  });
}

export interface PublishNoticeInput {
  title: string;
  description: string;
  collegeId: string;
  category: NoticeCategory;
  priority: NoticePriority;
  attachments: File[];
  idempotencyKey: string;
}

export function usePublishNotice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PublishNoticeInput) => {
      const form = new FormData();
      form.set('title', input.title);
      form.set('description', input.description);
      form.set('collegeId', input.collegeId);
      form.set('category', input.category);
      form.set('priority', input.priority);
      form.set('idempotencyKey', input.idempotencyKey);
      for (const file of input.attachments) form.append('attachments', file);
      return apiRequest<{ notice: NoticeDto; created: boolean }>('/api/notices', { method: 'POST', body: form });
    },
    onSuccess: ({ notice }) => {
      queryClient.setQueryData<NoticeDto[]>(NOTICES_KEY, (current) => [notice, ...(current ?? []).filter((item) => item.id !== notice.id)]);
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'mine'] });
    },
  });
}
