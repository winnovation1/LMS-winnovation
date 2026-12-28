import { useMemo } from 'react';
import { Layers, Users } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { TeamDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { apiRequest } from '../../lib/apiClient';

interface PersonOption {
  id: string;
  name: string;
  email: string;
}

interface TeamOptions {
  students: PersonOption[];
  mentors: PersonOption[];
  trainers: PersonOption[];
}

export function TeamsPage() {
  const teamsQuery = useQuery({
    queryKey: ['teams', 'managed'],
    queryFn: () => apiRequest<{ teams: TeamDto[] }>('/api/teams').then((r) => r.teams),
  });
  const optionsQuery = useQuery({
    queryKey: ['teams', 'options'],
    queryFn: () => apiRequest<TeamOptions>('/api/teams/options'),
  });
  const nameById = useMemo(() => {
    const people = [...(optionsQuery.data?.mentors ?? []), ...(optionsQuery.data?.trainers ?? [])];
    return new Map(people.map((person) => [person.id, person.name]));
  }, [optionsQuery.data]);
  const error = teamsQuery.error ?? optionsQuery.error;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Teams"
        subtitle="View teams, their members, and assigned faculty. Team management is handled by trainers."
      />
      <QueryState
        isLoading={teamsQuery.isLoading || optionsQuery.isLoading}
        error={error}
        onRetry={() => {
          void teamsQuery.refetch();
          void optionsQuery.refetch();
        }}
      >
        {(teamsQuery.data ?? []).length === 0 ? (
          <Card>
            <EmptyState icon={<Layers size={25} />} title="No teams yet" />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {(teamsQuery.data ?? []).map((team) => (
              <Card key={team.id}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold text-slate-900">{team.name}</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Mentor: {team.mentorId ? nameById.get(team.mentorId) ?? 'Assigned' : 'Not assigned'}
                      {' · '}
                      Trainer: {team.trainerId ? nameById.get(team.trainerId) ?? 'Assigned' : 'Not assigned'}
                    </p>
                  </div>
                  <Badge tone="blue">{team.members.length} members</Badge>
                </div>
                {team.members.length === 0 ? (
                  <p className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                    <Users size={14} /> No students assigned
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {team.members.map((member) => (
                      <span
                        key={member.studentId}
                        className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700"
                      >
                        {member.name}
                      </span>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </QueryState>
    </div>
  );
}
