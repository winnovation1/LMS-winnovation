import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Layers, Pencil, Plus, Search, Users } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TeamDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, LABEL_CLASS, SELECT_CLASS } from '../../components/ui/PageHeader';
import { apiRequest } from '../../lib/apiClient';
import { errorText } from './errorText';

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

function useTeams() {
  return useQuery({
    queryKey: ['teams', 'managed'],
    queryFn: () => apiRequest<{ teams: TeamDto[] }>('/api/teams').then((r) => r.teams),
  });
}

function useTeamOptions() {
  return useQuery({
    queryKey: ['teams', 'options'],
    queryFn: () => apiRequest<TeamOptions>('/api/teams/options'),
  });
}

function useSaveTeam() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id?: string;
      name: string;
      memberStudentIds: string[];
      mentorEmail?: string;
      trainerEmail?: string;
    }) => {
      const { id, ...body } = input;
      return apiRequest<{ team: TeamDto }>(id ? `/api/teams/${id}` : '/api/teams', {
        method: id ? 'PATCH' : 'POST',
        body,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['teams'] });
      void queryClient.invalidateQueries({ queryKey: ['trainer', 'teams'] });
    },
  });
}

interface TeamsManagerProps {
  /** Trainers become the trainer of teams they create (so they can manage them). */
  selfTrainerEmail?: string;
  description?: string;
}

export function TeamsManager({ selfTrainerEmail, description }: TeamsManagerProps) {
  const { data: teams = [], isLoading } = useTeams();
  const { data: options } = useTeamOptions();
  const [editing, setEditing] = useState<TeamDto | null>(null);
  const [open, setOpen] = useState(false);

  const nameById = useMemo(() => {
    const map = new Map<string, PersonOption>();
    [...(options?.mentors ?? []), ...(options?.trainers ?? [])].forEach((p) => map.set(p.id, p));
    return map;
  }, [options]);

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Layers size={17} /> Teams</h2>
          <p className="text-xs text-slate-500">{description ?? 'Group students into teams and assign a mentor and trainer.'}</p>
        </div>
        <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus size={16} /> Create team</Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : teams.length === 0 ? (
        <EmptyState icon={<Users size={26} />} title="No teams yet" description="Create a team, add students and assign a mentor." />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {teams.map((team) => (
            <div key={team.id} className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{team.name}</p>
                  <p className="text-xs text-slate-500">
                    Mentor: {team.mentorId ? (nameById.get(team.mentorId)?.name ?? 'Assigned') : '—'} · Trainer:{' '}
                    {team.trainerId ? (nameById.get(team.trainerId)?.name ?? 'Assigned') : '—'}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Badge tone="blue">{team.members.length} members</Badge>
                  <button type="button" title="Edit team" onClick={() => { setEditing(team); setOpen(true); }} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
                    <Pencil size={14} />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {team.members.length === 0 ? (
                  <span className="text-xs text-slate-400">No students yet</span>
                ) : (
                  team.members.map((m) => (
                    <span key={m.studentId} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{m.name}</span>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <TeamFormModal
        open={open}
        onClose={() => setOpen(false)}
        team={editing}
        options={options}
        selfTrainerEmail={selfTrainerEmail}
      />
    </Card>
  );
}

function TeamFormModal({
  open,
  onClose,
  team,
  options,
  selfTrainerEmail,
}: {
  open: boolean;
  onClose: () => void;
  team: TeamDto | null;
  options: TeamOptions | undefined;
  selfTrainerEmail?: string;
}) {
  const save = useSaveTeam();
  const [name, setName] = useState('');
  const [mentorId, setMentorId] = useState('');
  const [trainerId, setTrainerId] = useState('');
  const [members, setMembers] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(team?.name ?? '');
    setMentorId(team?.mentorId ?? '');
    const selfTrainer = options?.trainers.find((t) => t.email === selfTrainerEmail);
    setTrainerId(team?.trainerId ?? selfTrainer?.id ?? '');
    setMembers(new Set(team?.members.map((m) => m.studentId) ?? []));
    setQuery('');
    setError('');
  }, [open, team, options, selfTrainerEmail]);

  const q = query.trim().toLowerCase();
  const students = (options?.students ?? []).filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('Enter a team name.');
    const mentor = options?.mentors.find((m) => m.id === mentorId);
    const trainer = options?.trainers.find((t) => t.id === trainerId);
    if (selfTrainerEmail && trainer?.email !== selfTrainerEmail) {
      return setError('You must stay the trainer of teams you manage.');
    }
    try {
      await save.mutateAsync({
        id: team?.id,
        name: name.trim(),
        memberStudentIds: [...members],
        ...(mentor && { mentorEmail: mentor.email }),
        ...(trainer && { trainerEmail: trainer.email }),
      });
      onClose();
    } catch (err) {
      setError(errorText(err, "The team couldn't be saved."));
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <h2 className="text-lg font-semibold text-slate-900">{team ? 'Edit team' : 'Create team'}</h2>
        <div>
          <label className={LABEL_CLASS}>Team name</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Team Alpha" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASS}>Mentor</label>
            <select className={SELECT_CLASS} value={mentorId} onChange={(e) => setMentorId(e.target.value)}>
              <option value="">{team?.mentorId ? 'Keep current mentor' : 'No mentor'}</option>
              {options?.mentors.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>Trainer</label>
            <select className={SELECT_CLASS} value={trainerId} onChange={(e) => setTrainerId(e.target.value)} disabled={Boolean(selfTrainerEmail)}>
              <option value="">{team?.trainerId ? 'Keep current trainer' : 'No trainer'}</option>
              {options?.trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className={LABEL_CLASS}>Students</span>
            <span className="text-xs text-slate-500">{members.size} selected</span>
          </div>
          <div className="relative mb-2">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search students" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-100">
            {students.length === 0 ? (
              <p className="p-4 text-center text-xs text-slate-500">No students found.</p>
            ) : (
              students.map((s) => {
                const checked = members.has(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setMembers((prev) => {
                        const next = new Set(prev);
                        if (next.has(s.id)) next.delete(s.id);
                        else next.add(s.id);
                        return next;
                      })
                    }
                    className="flex w-full items-center gap-3 border-b border-slate-50 px-3 py-2 text-left last:border-0 hover:bg-slate-50"
                  >
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'}`}>
                      {checked && <Check size={12} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-800">{s.name}</span>
                      <span className="block truncate text-xs text-slate-500">{s.email}</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : team ? 'Save team' : 'Create team'}</Button>
        </div>
      </form>
    </Modal>
  );
}
