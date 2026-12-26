import { useMemo, useState } from 'react';
import { CalendarClock, ExternalLink, Pencil, XCircle } from 'lucide-react';
import type { MeetingPlatform } from '@forge-loom/shared-types';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useBatch, useBatches } from '../../features/batches/api';
import { useAssignableTrainers, useCreateCourseAdminSession, useCourseAdminSessions, useMyCourses, useUpdateCourseAdminSession, type CourseAdminSessionInput } from '../../features/course-admin/hooks';

const blank = { title: '', topic: '', description: '', instructions: '', trainerId: '', date: '', start: '', end: '', platform: 'google_meet' as MeetingPlatform, meetingLink: '' };
function asLocal(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function ClassSchedulingPage() {
  const { data: courses = [], isLoading } = useMyCourses();
  const [courseId, setCourseId] = useState('');
  const { data: batches = [] } = useBatches(courseId ? { courseId } : {});
  const [batchId, setBatchId] = useState('');
  const { data: sessions = [], isLoading: sessionsLoading } = useCourseAdminSessions(courseId || undefined);
  const create = useCreateCourseAdminSession(courseId);
  const update = useUpdateCourseAdminSession();
  const selectedCourse = courses.find((course) => course.id === courseId);
  const selectedBatch = batches.find((batch) => batch.id === batchId);
  const { data: batchDetails } = useBatch(batchId || null);
  const { data: availableTrainers = [], isLoading: trainersLoading, error: trainersError } = useAssignableTrainers(Boolean(batchId));
  const trainerOptions = useMemo(() => {
    const eligibleIds = new Set([
      selectedCourse?.trainerId,
      selectedBatch?.trainer?.id,
    ].filter((id): id is string => Boolean(id)));
    return availableTrainers.filter((trainer) => eligibleIds.has(trainer.id));
  }, [availableTrainers, selectedBatch, selectedCourse]);
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (isLoading) return <PageLoading />;

  function reset() { setEditingId(null); setForm(blank); }
  function edit(session: (typeof sessions)[number]) {
    setEditingId(session.id); setBatchId(session.cohortId ?? '');
    setForm({
      title: session.title ?? '', topic: session.topic ?? '', description: session.description ?? '', instructions: session.instructions ?? '',
      trainerId: session.trainerId ?? '', date: asLocal(session.scheduledDate).slice(0, 10), start: asLocal(session.scheduledDate).slice(11, 16), end: asLocal(session.endsAt).slice(11, 16),
      platform: session.meetingPlatform ?? 'google_meet', meetingLink: session.meetingLink ?? '',
    });
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (!courseId || !batchId || !form.trainerId || !form.date || !form.start || !form.end) { setError('Choose a course, batch, trainer, date, start time and end time.'); return; }
    const scheduledDate = new Date(`${form.date}T${form.start}`).toISOString();
    const endsAt = new Date(`${form.date}T${form.end}`).toISOString();
    if (new Date(endsAt) <= new Date(scheduledDate)) { setError('End time must be after start time.'); return; }
    const payload: CourseAdminSessionInput = {
      title: form.title.trim(), topic: form.topic.trim(), description: form.description.trim(), instructions: form.instructions.trim(),
      cohortId: batchId, trainerId: form.trainerId, scheduledDate, endsAt, mode: 'live_online',
      meetingPlatform: form.platform, meetingLink: form.meetingLink.trim(),
    };
    try {
      if (editingId) {
        await update.mutateAsync({ id: editingId, ...payload });
        setNotice('Class updated and affected users notified.');
      } else {
        await create.mutateAsync(payload);
        setNotice('Class scheduled and trainer and batch students notified.');
      }
      reset();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save this class.'); }
  }
  async function cancel(id: string, title: string | null) {
    if (!window.confirm(`Cancel ${title || 'this class'}? Students and the trainer will be notified.`)) return;
    setError(''); setNotice('');
    try { await update.mutateAsync({ id, status: 'cancelled', cancelReason: 'Cancelled by Course Admin' }); setNotice('Class cancelled and affected users notified.'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not cancel this class.'); }
  }

  const busy = create.isPending || update.isPending;
  return <div className="space-y-5">
    <PageHeader title="Class Scheduling" subtitle="Schedule and manage batch classes using the course session calendar." />
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
    <Card>
      <form className="space-y-4" onSubmit={(event) => void submit(event)}>
        <h2 className="font-semibold text-slate-900">{editingId ? 'Edit scheduled class' : 'Schedule a class'}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <select aria-label="Course" className="rounded-lg border border-slate-300 p-2 text-sm" value={courseId} onChange={(event) => { setCourseId(event.target.value); setBatchId(''); reset(); }}>
            <option value="">Choose course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
          <select aria-label="Batch" className="rounded-lg border border-slate-300 p-2 text-sm" value={batchId} disabled={!courseId} onChange={(event) => { setBatchId(event.target.value); setForm((old) => ({ ...old, trainerId: '' })); }}>
            <option value="">Choose batch</option>{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name} · {batch.studentCount} students</option>)}
          </select>
          <input className="rounded-lg border border-slate-300 p-2 text-sm" placeholder="Class title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          <input className="rounded-lg border border-slate-300 p-2 text-sm" placeholder="Topic" value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} />
          <select aria-label="Assigned trainer" className="rounded-lg border border-slate-300 p-2 text-sm" value={form.trainerId} disabled={!batchId || trainersLoading || Boolean(trainersError) || !trainerOptions.length} onChange={(event) => setForm({ ...form, trainerId: event.target.value })} required>
            <option value="">{trainersLoading ? 'Loading trainers…' : 'Choose Trainer'}</option>{trainerOptions.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name} · {trainer.email}{trainer.collegeName ? ` · ${trainer.collegeName}` : ''}</option>)}
          </select>
          <select aria-label="Meeting platform" className="rounded-lg border border-slate-300 p-2 text-sm" value={form.platform} onChange={(event) => setForm({ ...form, platform: event.target.value as MeetingPlatform })}>
            <option value="google_meet">Google Meet</option><option value="zoom">Zoom</option><option value="microsoft_teams">Microsoft Teams</option><option value="other">Other</option>
          </select>
          <input aria-label="Class date" type="date" className="rounded-lg border border-slate-300 p-2 text-sm" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required />
          <div className="grid grid-cols-2 gap-2"><input aria-label="Start time" type="time" className="rounded-lg border border-slate-300 p-2 text-sm" value={form.start} onChange={(event) => setForm({ ...form, start: event.target.value })} required /><input aria-label="End time" type="time" className="rounded-lg border border-slate-300 p-2 text-sm" value={form.end} onChange={(event) => setForm({ ...form, end: event.target.value })} required /></div>
          <input className="rounded-lg border border-slate-300 p-2 text-sm md:col-span-2" type="url" placeholder="Actual meeting URL" value={form.meetingLink} onChange={(event) => setForm({ ...form, meetingLink: event.target.value })} required />
          <textarea className="rounded-lg border border-slate-300 p-2 text-sm md:col-span-2" placeholder="Description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          <textarea className="rounded-lg border border-slate-300 p-2 text-sm md:col-span-2" placeholder="Optional instructions" value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} />
        </div>
        {trainersLoading && batchId && <p role="status" className="text-xs text-slate-500">Loading eligible trainers…</p>}
        {trainersError && batchId && <p role="alert" className="text-xs text-red-700">Could not load eligible trainers. Please try again.</p>}
        {!trainersLoading && !trainersError && !trainerOptions.length && batchId && <p className="text-xs text-amber-700">No eligible trainers are assigned to this course or batch.</p>}
        {batchId && <div className="text-xs text-slate-500"><p>Notifying {batchDetails?.members.length ?? selectedBatch?.studentCount ?? 0} enrolled students in this batch.</p>{batchDetails?.members.length ? <details className="mt-1"><summary className="cursor-pointer text-blue-700">View student recipients</summary><p className="mt-1">{batchDetails.members.map((member) => `${member.name} (${member.email})`).join(', ')}</p></details> : null}</div>}
        <div className="flex gap-2"><Button type="submit" disabled={busy || !courseId || !batchId || !trainerOptions.length}>{busy ? 'Saving…' : editingId ? 'Save changes' : 'Schedule class'}</Button>{editingId && <Button type="button" variant="secondary" onClick={reset}>Stop editing</Button>}</div>
      </form>
    </Card>
    <Card>
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900"><CalendarClock size={16} /> Course classes</h2>
      {!courseId ? <p className="text-sm text-slate-500">Choose a course to see its classes.</p> : sessionsLoading ? <p className="text-sm text-slate-500">Loading classes…</p> : !sessions.length ? <p className="text-sm text-slate-500">No classes scheduled for this course.</p> : <ul className="divide-y divide-slate-100">{sessions.map((session) => <li key={session.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="font-medium text-slate-800">{session.title ?? 'Class'} {session.status === 'cancelled' && <span className="text-xs text-red-600">Cancelled</span>}</p><p className="text-xs text-slate-500">{new Date(session.scheduledDate).toLocaleString()} – {session.endsAt ? new Date(session.endsAt).toLocaleTimeString() : '—'} · {session.batchName ?? batches.find((batch) => batch.id === session.cohortId)?.name ?? 'Course class'}{session.topic ? ` · ${session.topic}` : ''}</p>{session.description && <p className="mt-1 text-sm text-slate-600">{session.description}</p>}</div>{session.meetingLink && <a className="inline-flex items-center gap-1 text-xs text-blue-600" href={session.meetingLink} target="_blank" rel="noreferrer">Join link <ExternalLink size={12} /></a>}{session.status === 'scheduled' && <><button aria-label={`Edit ${session.title ?? 'class'}`} className="rounded p-2 text-slate-600 hover:bg-slate-100" onClick={() => edit(session)}><Pencil size={15} /></button><button aria-label={`Cancel ${session.title ?? 'class'}`} className="rounded p-2 text-red-600 hover:bg-red-50" onClick={() => void cancel(session.id, session.title)}><XCircle size={15} /></button></>}</li>)}</ul>}
    </Card>
  </div>;
}
