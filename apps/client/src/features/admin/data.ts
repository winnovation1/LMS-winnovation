import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminUserRowDto,
  AnalyticsDto,
  NationalStatsDto,
} from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';

export interface NationalStats {
  totalColleges: number;
  totalStudents: number;
  venturesLaunched: number;
  employabilityLiftPercent: number | null;
}

export type UserStatus = 'active' | 'pending_verification' | 'suspended';

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  college: string;
  status: UserStatus;
}

export function useAnalytics(days = 7) {
  return useQuery({
    queryKey: ['admin', 'analytics', days],
    queryFn: () =>
      apiRequest<AnalyticsDto>(`/api/admin/analytics?days=${days}`),
  });
}

export function useNationalStats() {
  return useQuery({
    queryKey: ['admin', 'national-stats'],
    queryFn: () => apiRequest<NationalStatsDto>('/api/admin/national-stats'),
  });
}

export function useAdminUsers() {
  return useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () =>
      apiRequest<{ users: AdminUserRowDto[] }>('/api/admin/users').then((r) =>
        r.users.map((u): AdminUserRow => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          college: u.collegeName ?? '—',
          status: u.status,
        }))
      ),
  });
}

export function useUpdateUserStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; status: 'active' | 'suspended' }) =>
      apiRequest(`/api/admin/users/${input.id}/status`, {
        method: 'PATCH',
        body: { status: input.status },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}
