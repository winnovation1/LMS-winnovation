import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, ShieldCheck, UserRound } from 'lucide-react';
import type { PersonRowDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageLoading } from '../../components/ui/PageLoading';
import { EmptyState, LABEL_CLASS, LoadError, PageHeader, SELECT_CLASS } from '../../components/ui/PageHeader';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import {
  useColleges,
  useCreatePerson,
  usePeople,
  useSetUserStatus,
  useUpdatePerson,
  type PeopleRole,
} from './api';
import { errorText } from './errorText';
import { formatDate } from './format';

const COPY: Record<PeopleRole, { title: string; singular: string; subtitle: string; countLabel: string }> = {
  student: {
    title: 'Students',
    singular: 'Student',
    subtitle: 'Every registered student. Add students, then enroll them in batches.',
    countLabel: 'Courses',
  },
  trainer: {
    title: 'Trainers',
    singular: 'Trainer',
    subtitle: 'Trainers you can assign to courses and batches.',
    countLabel: 'Courses',
  },
  mentor: {
    title: 'Mentors',
    singular: 'Mentor',
    subtitle: 'Mentors you can assign to batches and teams.',
    countLabel: 'Mentees',
  },
  course_admin: {
    title: 'Course Admins',
    singular: 'Course Admin',
    subtitle: 'Curriculum authors who build and publish courses.',
    countLabel: '—',
  },
  college_admin: {
    title: 'College Admins',
    singular: 'College Admin',
    subtitle: 'Administrators of partner colleges.',
    countLabel: '—',
  },
};

const STATUS_TONE = { active: 'green', pending_verification: 'amber', suspended: 'red' } as const;
const NEEDS_COLLEGE: PeopleRole[] = ['student', 'trainer', 'mentor', 'college_admin'];

export function PeopleDirectory({ role }: { role: PeopleRole }) {
  const copy = COPY[role];
  const { data: people = [], isLoading, error: loadError, refetch } = usePeople(role);
  const { data: colleges = [] } = useColleges();
  const setStatus = useSetUserStatus();

  const [query, setQuery] = useState('');
  const [collegeFilter, setCollegeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<PersonRowDto | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState('');

  const q = query.trim().toLowerCase();
  const filtered = people.filter(
    (p) =>
      (!q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q) || (p.domain?.toLowerCase().includes(q) ?? false)) &&
      (!collegeFilter || p.collegeId === collegeFilter) &&
      (!statusFilter || p.status === statusFilter)
  );

  function exportList() {
    void exportRowsToExcel(
      filtered.map((p) => ({
        name: p.name,
        email: p.email,
        college: p.collegeName ?? '',
        status: p.status,
        batches: p.batchCount,
        [copy.countLabel.toLowerCase()]: p.primaryCount,
        ...(role === 'student' && { builderScore: p.builderScore ?? 0, domain: p.domain ?? '' }),
        joined: formatDate(p.createdAt),
      })),
      copy.title,
      `${copy.title.toLowerCase().replace(/\s+/g, '-')}.xlsx`
    );
  }

  if (isLoading) return <PageLoading />;

  return (
    <div>
      <PageHeader
        title={copy.title}
        subtitle={copy.subtitle}
        actions={
          <>
            <Button variant="secondary" onClick={exportList} disabled={filtered.length === 0}>Export</Button>
            <Button onClick={() => setAdding(true)}><Plus size={16} /> Add {copy.singular}</Button>
          </>
        }
      />

      {created && (
        <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Account created for <b>{created.email}</b>. Temporary password:{' '}
          <code className="rounded bg-white px-1.5 py-0.5 font-mono">{created.password}</code> — share it with them; it is shown only once.
          <button type="button" className="ml-3 text-xs font-medium underline" onClick={() => setCreated(null)}>Dismiss</button>
        </div>
      )}
      {loadError && <LoadError message={errorText(loadError, "Couldn't load this list.")} onRetry={() => void refetch()} />}
      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search by name, email or domain" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {NEEDS_COLLEGE.includes(role) && (
            <select className={`${SELECT_CLASS} w-auto`} value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)}>
              <option value="">All colleges</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <select className={`${SELECT_CLASS} w-auto`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="pending_verification">Pending</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        <p className="mb-2 text-xs text-slate-500">Showing {filtered.length} of {people.length}</p>

        {filtered.length === 0 ? (
          <EmptyState icon={<UserRound size={26} />} title={people.length === 0 ? `No ${copy.title.toLowerCase()} yet` : 'Nobody matches these filters'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  {NEEDS_COLLEGE.includes(role) && <th className="px-3 py-2">College</th>}
                  {(role === 'student' || role === 'trainer' || role === 'mentor') && <th className="px-3 py-2">Batches</th>}
                  {copy.countLabel !== '—' && <th className="px-3 py-2">{copy.countLabel}</th>}
                  {role === 'student' && <th className="px-3 py-2">Builder score</th>}
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Last login</th>
                  <th className="py-2 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="align-top">
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-slate-800">{p.name}</p>
                      <p className="text-xs text-slate-500">{p.email}</p>
                      {p.domain && <p className="text-[11px] text-slate-400">{p.domain}</p>}
                    </td>
                    {NEEDS_COLLEGE.includes(role) && <td className="px-3 py-2.5 text-slate-600">{p.collegeName ?? '—'}</td>}
                    {(role === 'student' || role === 'trainer' || role === 'mentor') && <td className="px-3 py-2.5 text-slate-700">{p.batchCount}</td>}
                    {copy.countLabel !== '—' && <td className="px-3 py-2.5 text-slate-700">{p.primaryCount}</td>}
                    {role === 'student' && <td className="px-3 py-2.5 text-slate-700">{p.builderScore ?? 0}</td>}
                    <td className="px-3 py-2.5"><Badge tone={STATUS_TONE[p.status]}>{p.status === 'pending_verification' ? 'Pending' : p.status === 'active' ? 'Active' : 'Suspended'}</Badge></td>
                    <td className="px-3 py-2.5 text-xs text-slate-500">{p.lastLoginAt ? formatDate(p.lastLoginAt) : 'Never'}</td>
                    <td className="py-2.5 pl-3">
                      <div className="flex justify-end gap-1">
                        <button type="button" title="Edit" onClick={() => setEditing(p)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><Pencil size={14} /></button>
                        <button
                          type="button"
                          disabled={setStatus.isPending}
                          onClick={() => {
                            setError('');
                            setStatus.mutate(
                              { id: p.id, status: p.status === 'suspended' ? 'active' : 'suspended' },
                              { onError: (err) => setError(errorText(err, "Couldn't change the status.")) }
                            );
                          }}
                          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                        >
                          <ShieldCheck size={13} /> {p.status === 'suspended' ? 'Reinstate' : 'Suspend'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <PersonFormModal
        role={role}
        open={adding || Boolean(editing)}
        person={editing}
        onClose={() => { setAdding(false); setEditing(null); }}
        onCreated={(email, password) => password && setCreated({ email, password })}
      />
    </div>
  );
}

function PersonFormModal({
  role,
  open,
  person,
  onClose,
  onCreated,
}: {
  role: PeopleRole;
  open: boolean;
  person: PersonRowDto | null;
  onClose: () => void;
  onCreated: (email: string, password: string | null) => void;
}) {
  const copy = COPY[role];
  const { data: colleges = [] } = useColleges();
  const createPerson = useCreatePerson();
  const updatePerson = useUpdatePerson();
  const [form, setForm] = useState({ name: '', email: '', collegeId: '', password: '', domain: '', skills: '', linkedIn: '' });
  const [error, setError] = useState('');
  const [lastKey, setLastKey] = useState<string | null>(null);

  const key = open ? (person?.id ?? 'new') : null;
  if (key !== lastKey) {
    setLastKey(key);
    setError('');
    setForm({
      name: person?.name ?? '',
      email: person?.email ?? '',
      collegeId: person?.collegeId ?? (colleges.length === 1 ? (colleges[0]?.id ?? '') : ''),
      password: '',
      domain: person?.domain ?? '',
      skills: person?.skills.join(', ') ?? '',
      linkedIn: person?.linkedIn ?? '',
    });
  }

  const set = (field: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (form.name.trim().length < 2) return setError('Enter a name.');
    if (!person && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError('Enter a valid email address.');
    if (NEEDS_COLLEGE.includes(role) && !form.collegeId) return setError('Select a college.');
    if (form.password && form.password.length < 8) return setError('Password must be at least 8 characters.');
    const skills = form.skills.split(',').map((s) => s.trim()).filter(Boolean);

    try {
      if (person) {
        await updatePerson.mutateAsync({
          id: person.id,
          name: form.name.trim(),
          ...(form.collegeId && form.collegeId !== person.collegeId && { collegeId: form.collegeId }),
          ...(role === 'student' && { domain: form.domain.trim() || null, skills, linkedIn: form.linkedIn.trim() || null }),
        });
      } else {
        const result = await createPerson.mutateAsync({
          name: form.name.trim(),
          email: form.email.trim(),
          role,
          collegeId: form.collegeId || null,
          ...(form.password && { password: form.password }),
          ...(role === 'student' && { domain: form.domain.trim() || undefined, skills, linkedIn: form.linkedIn.trim() || undefined }),
        });
        onCreated(result.person.email, result.temporaryPassword);
      }
      onClose();
    } catch (err) {
      setError(errorText(err, 'Saving failed. Please try again.'));
    }
  }

  const saving = createPerson.isPending || updatePerson.isPending;

  return (
    <Modal open={open} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <h2 className="text-lg font-semibold text-slate-900">{person ? `Edit ${copy.singular}` : `Add ${copy.singular}`}</h2>
        <div>
          <label className={LABEL_CLASS}>Full name</label>
          <Input value={form.name} onChange={set('name')} maxLength={120} />
        </div>
        <div>
          <label className={LABEL_CLASS}>Email (Gmail or college email)</label>
          <Input type="email" value={form.email} onChange={set('email')} disabled={Boolean(person)} />
        </div>
        {NEEDS_COLLEGE.includes(role) && (
          <div>
            <label className={LABEL_CLASS}>College</label>
            <select className={SELECT_CLASS} value={form.collegeId} onChange={set('collegeId')}>
              <option value="">Select college</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
        {role === 'student' && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={LABEL_CLASS}>Domain</label>
                <Input value={form.domain} onChange={set('domain')} placeholder="AI / Web / Data" />
              </div>
              <div>
                <label className={LABEL_CLASS}>Skills (comma separated)</label>
                <Input value={form.skills} onChange={set('skills')} placeholder="Python, React" />
              </div>
            </div>
            <div>
              <label className={LABEL_CLASS}>LinkedIn URL</label>
              <Input value={form.linkedIn} onChange={set('linkedIn')} placeholder="https://linkedin.com/in/…" />
            </div>
          </>
        )}
        {!person && (
          <div>
            <label className={LABEL_CLASS}>Password (optional)</label>
            <Input type="password" value={form.password} onChange={set('password')} placeholder="Leave blank to generate one" autoComplete="new-password" />
          </div>
        )}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : person ? 'Save' : `Add ${copy.singular}`}</Button>
        </div>
      </form>
    </Modal>
  );
}
