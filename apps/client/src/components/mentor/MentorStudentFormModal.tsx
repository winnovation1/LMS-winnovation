import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TeamDto } from '@forge-loom/shared-types';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { LABEL_CLASS, SELECT_CLASS } from '../ui/PageHeader';
import { apiRequest } from '../../lib/apiClient';
import { errorText } from '../../features/batches/errorText';

const NO_TEAMS: TeamDto[] = [];

export interface MentorStudentFormValues {
  /** Student user id — set when editing. */
  id?: string;
  name: string;
  email: string;
  domain?: string | null;
  skills?: string[];
  linkedIn?: string | null;
  teamName?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  student?: MentorStudentFormValues | null;
}

/** Mentor Panel: add a student to the roster or edit a mentee's details. */
export function MentorStudentFormModal({ open, onClose, student }: Props) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(student?.id);
  const { data: teamsData } = useQuery({
    queryKey: ['mentor', 'own-teams'],
    queryFn: () => apiRequest<{ teams: TeamDto[] }>('/api/teams').then((r) => r.teams),
    enabled: open,
  });
  const teams = teamsData ?? NO_TEAMS;

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      isEdit
        ? apiRequest<{ temporaryPassword?: string | null }>(`/api/mentor/students/${student!.id}`, { method: 'PATCH', body })
        : apiRequest<{ temporaryPassword?: string | null }>('/api/mentor/students', {
            method: 'POST',
            body,
          }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentor'] });
    },
  });

  const [form, setForm] = useState({ name: '', email: '', domain: '', skills: '', linkedIn: '', teamId: '' });
  const [error, setError] = useState('');
  const [created, setCreated] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setCreated(null);
    const team = teams.find((t) => t.name === student?.teamName);
    setForm({
      name: student?.name ?? '',
      email: student?.email ?? '',
      domain: student?.domain ?? '',
      skills: (student?.skills ?? []).join(', '),
      linkedIn: student?.linkedIn ?? '',
      teamId: team?.id ?? '',
    });
    // teams load async; re-run when they arrive so the current team is preselected
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, student, teamsData]);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 2) return setError('Enter the student name.');
    if (!isEdit && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError('Enter a valid email address.');
    if (form.linkedIn.trim() && !/^https?:\/\/(www\.)?linkedin\.com\//i.test(form.linkedIn.trim())) {
      return setError('LinkedIn must be a full linkedin.com URL.');
    }
    const body = {
      name: form.name.trim(),
      ...(!isEdit && { email: form.email.trim() }),
      domain: form.domain.trim() || null,
      skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
      linkedIn: form.linkedIn.trim() || null,
      ...(form.teamId ? { teamId: form.teamId } : {}),
    };
    try {
      const result = await save.mutateAsync(body);
      if (!isEdit && result.temporaryPassword) {
        setCreated(`Account created for ${form.email.trim()} — temporary password: ${result.temporaryPassword}`);
        return;
      }
      onClose();
    } catch (err) {
      setError(errorText(err, "The student couldn't be saved."));
    }
  }

  return (
    <Modal open={open} onClose={onClose}>
      {created ? (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Student added</h2>
          <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">{created}. Share it with the student; it is shown only once.</p>
          <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3" noValidate>
          <h2 className="text-lg font-semibold text-slate-900">{isEdit ? 'Edit student info' : 'Add student'}</h2>
          {!isEdit && (
            <p className="text-xs text-slate-500">
              Existing students are linked by email; new emails get a student account at your college.
            </p>
          )}
          <div>
            <label className={LABEL_CLASS}>Name</label>
            <Input value={form.name} onChange={set('name')} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Email</label>
            <Input type="email" value={form.email} onChange={set('email')} disabled={isEdit} placeholder="student@gmail.com" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLASS}>Domain</label>
              <Input value={form.domain} onChange={set('domain')} placeholder="AI / Web / FinTech" />
            </div>
            <div>
              <label className={LABEL_CLASS}>Team</label>
              <select className={SELECT_CLASS} value={form.teamId} onChange={set('teamId')}>
                <option value="">{isEdit ? 'Keep current team' : 'No team'}</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS}>Skills (comma separated)</label>
            <Input value={form.skills} onChange={set('skills')} placeholder="Python, React, SQL" />
          </div>
          <div>
            <label className={LABEL_CLASS}>LinkedIn URL</label>
            <Input value={form.linkedIn} onChange={set('linkedIn')} placeholder="https://linkedin.com/in/…" />
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Add student'}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
