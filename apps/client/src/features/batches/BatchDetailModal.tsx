import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Download,
  FileSpreadsheet,
  GraduationCap,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { CohortMembershipResultDto } from '@forge-loom/shared-types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { Spinner } from '../../components/ui/Spinner';
import { Tabs } from '../../components/ui/Tabs';
import { TEXTAREA_CLASS } from '../../components/ui/PageHeader';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import {
  useAddBatchMembers,
  useAssignBatchMentor,
  useBatch,
  useBatchMentorOptions,
  useImportBatchMembers,
  useRemoveBatchMember,
} from './api';
import { parseStudentSheet, downloadStudentTemplate } from './spreadsheet';
import { errorText } from './errorText';
import { ImportResultSummary } from './ImportResultSummary';
import { formatDate, PHASE_LABEL, PHASE_TONE } from './format';

export interface StudentCandidate {
  id: string;
  name: string;
  email: string;
}

interface BatchDetailModalProps {
  batchId: string | null;
  onClose: () => void;
  /** Whether the viewer may add / remove students. */
  canManageMembers: boolean;
  /** Students the viewer can pick from (search list). Omit to allow email/Excel only. */
  candidates?: StudentCandidate[];
  /** Whether unregistered emails may get new student accounts. */
  allowCreateAccounts?: boolean;
  /** Whether the viewer may assign / change the batch mentor. */
  canManageMentor?: boolean;
}

type Tab = 'roster' | 'add';

const EMAIL_SPLIT = /[\s,;]+/;

export function BatchDetailModal({
  batchId,
  onClose,
  canManageMembers,
  candidates,
  allowCreateAccounts = true,
  canManageMentor = false,
}: BatchDetailModalProps) {
  const { data: batch, isLoading, error } = useBatch(batchId);
  const { data: mentorOptions = [] } = useBatchMentorOptions(batchId, canManageMentor);
  const assignMentor = useAssignBatchMentor(batchId ?? '');
  const addMembers = useAddBatchMembers(batchId ?? '');
  const importMembers = useImportBatchMembers(batchId ?? '');
  const removeMember = useRemoveBatchMember(batchId ?? '');

  const [tab, setTab] = useState<Tab>('roster');
  const [rosterQuery, setRosterQuery] = useState('');
  const [pickQuery, setPickQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [emailText, setEmailText] = useState('');
  const [createMissing, setCreateMissing] = useState(allowCreateAccounts);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [result, setResult] = useState<CohortMembershipResultDto | null>(null);
  const [mentorId, setMentorId] = useState('');
  const [mentorError, setMentorError] = useState('');

  useEffect(() => {
    setMentorId(batch?.mentor?.id ?? '');
    setMentorError('');
  }, [batch?.id, batch?.mentor?.id]);

  const memberIds = useMemo(() => new Set(batch?.members.map((m) => m.studentId) ?? []), [batch]);
  const rq = rosterQuery.trim().toLowerCase();
  const members = (batch?.members ?? []).filter(
    (m) => !rq || m.name.toLowerCase().includes(rq) || m.email.toLowerCase().includes(rq)
  );
  const pq = pickQuery.trim().toLowerCase();
  const pickable = (candidates ?? [])
    .filter((c) => !memberIds.has(c.id))
    .filter((c) => !pq || c.name.toLowerCase().includes(pq) || c.email.toLowerCase().includes(pq))
    .slice(0, 60);

  function close() {
    setTab('roster');
    setPicked(new Set());
    setEmailText('');
    setResult(null);
    setActionError('');
    setActionNotice('');
    onClose();
  }

  async function run(action: () => Promise<CohortMembershipResultDto>) {
    setActionError('');
    setActionNotice('');
    setResult(null);
    try {
      setResult(await action());
      setPicked(new Set());
      setEmailText('');
    } catch (err) {
      setActionError(errorText(err, "Students couldn't be added. Please try again."));
    }
  }

  async function handleSheet(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = await parseStudentSheet(file);
      if (parsed.rows.length === 0) {
        setActionError('No rows with an email column were found in that sheet.');
        return;
      }
      await run(() => importMembers.mutateAsync({ rows: parsed.rows, createMissing }));
    } catch {
      setActionError("That file couldn't be read. Upload an .xlsx, .xls or .csv file.");
    }
  }

  function addEmails() {
    const emails = emailText.split(EMAIL_SPLIT).map((e) => e.trim()).filter(Boolean);
    if (emails.length === 0) {
      setActionError('Enter at least one email address.');
      return;
    }
    // "Name <email>" pairs are not supported here; use the sheet for names.
    void run(() =>
      importMembers.mutateAsync({ rows: emails.map((email) => ({ email })), createMissing: false })
    );
  }

  function exportRoster() {
    if (!batch) return;
    void exportRowsToExcel(
      batch.members.map((m) => ({
        name: m.name,
        email: m.email,
        course: batch.course?.title ?? '',
        progressPercent: m.progressPercent,
        lessonsCompleted: `${m.modulesCompleted}/${m.modulesTotal}`,
        attendancePercent: m.attendancePercent ?? '',
        completed: m.isComplete ? 'yes' : 'no',
      })),
      'Batch roster',
      `${batch.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-roster.xlsx`
    );
  }

  const busy = addMembers.isPending || importMembers.isPending;
  const canAddMembers = canManageMembers && batch?.status === 'active';

  return (
    <Modal open={Boolean(batchId)} onClose={close} size="xl">
      {isLoading || !batch ? (
        <div className="flex min-h-[200px] items-center justify-center">
          {error ? (
            <p className="text-sm text-red-600">{errorText(error, "This batch couldn't be loaded.")}</p>
          ) : (
            <Spinner />
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-semibold text-slate-900">{batch.name}</h2>
                <Badge tone={batch.status === 'active' ? 'green' : 'slate'}>
                  {batch.status === 'active' ? 'Active' : 'Archived'}
                </Badge>
                <Badge tone={PHASE_TONE[batch.phase]}>{PHASE_LABEL[batch.phase]}</Badge>
              </div>
              <p className="text-sm text-slate-500">{batch.collegeName ?? 'College'}</p>
            </div>
            <button type="button" onClick={close} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">
              <X size={18} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Info icon={<GraduationCap size={15} />} label="Course" value={batch.course?.title ?? 'Not assigned'} />
            <Info icon={<Users size={15} />} label="Students" value={String(batch.studentCount)} />
            <Info label="Trainer" value={batch.trainer?.name ?? 'Not assigned'} />
            <Info label="Mentor" value={batch.mentor?.name ?? 'Not assigned'} />
            <Info icon={<CalendarDays size={15} />} label="Dates" value={`${formatDate(batch.startDate)} – ${formatDate(batch.endDate)}`} wide />
            <div className="col-span-2 rounded-lg bg-slate-50 p-3">
              <div className="mb-1 flex justify-between text-xs text-slate-500">
                <span>Batch progress</span>
                <span className="font-semibold text-slate-800">{batch.progressPercent}%</span>
              </div>
              <ProgressBar percent={batch.progressPercent} />
            </div>
          </div>

          {canManageMentor && (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 p-3">
              <label className="min-w-[220px] flex-1 text-xs font-medium text-slate-600">
                Assigned mentor
                <select
                  className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  value={mentorId}
                  onChange={(event) => setMentorId(event.target.value)}
                >
                  <option value="">No mentor assigned</option>
                  {mentorOptions.map((mentor) => (
                    <option key={mentor.id} value={mentor.id}>
                      {mentor.name} · {mentor.email}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                variant="secondary"
                disabled={assignMentor.isPending || mentorId === (batch.mentor?.id ?? '')}
                onClick={() => {
                  setMentorError('');
                  assignMentor.mutate(mentorId || null, {
                    onError: (err) => setMentorError(errorText(err, "The mentor assignment couldn't be saved.")),
                  });
                }}
              >
                {assignMentor.isPending ? 'Saving…' : 'Save mentor'}
              </Button>
              {mentorError && <p className="w-full text-xs text-red-600">{mentorError}</p>}
            </div>
          )}

          {canManageMembers && (
            <Tabs<Tab>
              tabs={
                canAddMembers
                  ? [
                      { value: 'roster', label: `Students (${batch.studentCount})` },
                      { value: 'add', label: 'Add students' },
                    ]
                  : [{ value: 'roster', label: `Students (${batch.studentCount})` }]
              }
              value={canAddMembers ? tab : 'roster'}
              onChange={(v) => { setTab(v); setResult(null); setActionError(''); setActionNotice(''); }}
            />
          )}

          {actionError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p>}
          {actionNotice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{actionNotice}</p>}
          {result && <ImportResultSummary result={result} />}

          {tab === 'roster' || !canAddMembers ? (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input className="pl-9" placeholder="Search students" value={rosterQuery} onChange={(e) => setRosterQuery(e.target.value)} />
                </div>
                <Button variant="secondary" onClick={exportRoster} disabled={batch.members.length === 0}>
                  <Download size={14} /> Export
                </Button>
              </div>
              {members.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                  {batch.members.length === 0 ? 'No students in this batch yet.' : 'No students match your search.'}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-100">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Student</th>
                        <th className="px-3 py-2">Progress</th>
                        {batch.course?.deliveryMode === 'offline' && <th className="px-3 py-2">Attendance</th>}
                        <th className="px-3 py-2">Status</th>
                        {canManageMembers && <th className="px-3 py-2" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {members.map((m) => (
                        <tr key={m.studentId}>
                          <td className="px-3 py-2">
                            <p className="font-medium text-slate-800">{m.name}</p>
                            <p className="text-xs text-slate-500">{m.email}</p>
                          </td>
                          <td className="w-40 px-3 py-2">
                            <div className="mb-1 text-xs text-slate-600">{m.progressPercent}% · {m.modulesCompleted}/{m.modulesTotal}</div>
                            <ProgressBar percent={m.progressPercent} colorClassName={m.isComplete ? 'bg-emerald-500' : 'bg-blue-600'} />
                          </td>
                          {batch.course?.deliveryMode === 'offline' && (
                            <td className="px-3 py-2 text-xs text-slate-600">{m.attendancePercent === null ? '—' : `${m.attendancePercent}%`}</td>
                          )}
                          <td className="px-3 py-2">
                            {m.isComplete ? (
                              <Badge tone="green">Completed</Badge>
                            ) : m.enrollmentStatus ? (
                              <Badge tone="blue">Enrolled</Badge>
                            ) : (
                              <Badge tone="slate">{batch.course ? 'Not enrolled' : 'Member'}</Badge>
                            )}
                          </td>
                          {canManageMembers && (
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                                title="Remove from batch"
                                disabled={removeMember.isPending}
                                onClick={() => {
                                  if (window.confirm(`Remove ${m.name} from ${batch.name}? Their course progress is kept.`)) {
                                    removeMember.mutate(m.studentId, {
                                      onSuccess: () => setActionNotice(`${m.name} was removed from the batch.`),
                                      onError: (err) => setActionError(errorText(err, "Couldn't remove the student.")),
                                    });
                                  }
                                }}
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {candidates && (
                <section>
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <UserPlus size={15} /> Search registered students
                  </h3>
                  <div className="relative mb-2">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input className="pl-9" placeholder="Search by name or email" value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} />
                  </div>
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-100">
                    {pickable.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-500">No more students to add.</p>
                    ) : (
                      pickable.map((c) => {
                        const checked = picked.has(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setPicked((prev) => {
                                const next = new Set(prev);
                                if (next.has(c.id)) next.delete(c.id);
                                else next.add(c.id);
                                return next;
                              })
                            }
                            className="flex w-full items-center gap-3 border-b border-slate-50 px-3 py-2 text-left last:border-0 hover:bg-slate-50"
                          >
                            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'}`}>
                              {checked && <Check size={12} />}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-slate-800">{c.name}</span>
                              <span className="block truncate text-xs text-slate-500">{c.email}</span>
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                  <div className="mt-2 flex justify-end">
                    <Button disabled={picked.size === 0 || busy} onClick={() => void run(() => addMembers.mutateAsync([...picked]))}>
                      {busy ? 'Adding…' : `Add ${picked.size || ''} selected`}
                    </Button>
                  </div>
                </section>
              )}

              <section>
                <h3 className="mb-2 text-sm font-semibold text-slate-800">Add by email (Gmail or college email)</h3>
                <textarea
                  rows={3}
                  className={TEXTAREA_CLASS}
                  placeholder="student.one@gmail.com, student.two@gmail.com"
                  value={emailText}
                  onChange={(e) => setEmailText(e.target.value)}
                />
                <div className="mt-2 flex justify-end">
                  <Button variant="secondary" disabled={busy || !emailText.trim()} onClick={addEmails}>
                    Add emails
                  </Button>
                </div>
              </section>

              <section className="rounded-lg border border-dashed border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <FileSpreadsheet size={15} /> Bulk enroll from Excel / CSV
                  </h3>
                  <button type="button" onClick={() => void downloadStudentTemplate()} className="text-xs font-medium text-blue-600 hover:underline">
                    Download template
                  </button>
                </div>
                <p className="mb-2 text-xs text-slate-500">Columns: <b>name</b>, <b>email</b>. Existing students are matched by email.</p>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  disabled={busy}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium"
                  onChange={(e) => {
                    void handleSheet(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                {allowCreateAccounts && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                    <input type="checkbox" checked={createMissing} onChange={(e) => setCreateMissing(e.target.checked)} />
                    Create student accounts for unregistered emails
                  </label>
                )}
                {busy && <p className="mt-2 text-xs text-slate-500">Importing…</p>}
              </section>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function Info({ icon, label, value, wide }: { icon?: React.ReactNode; label: string; value: string; wide?: boolean }) {
  return (
    <div className={`rounded-lg bg-slate-50 p-3 ${wide ? 'col-span-2' : ''}`}>
      <p className="mb-0.5 flex items-center gap-1 text-xs text-slate-500">{icon}{label}</p>
      <p className="truncate font-medium text-slate-800" title={value}>{value}</p>
    </div>
  );
}
