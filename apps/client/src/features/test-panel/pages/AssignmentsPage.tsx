import { useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Ban, CheckCircle2, Clock3, Mail, RefreshCw, Send, ShieldCheck, Users } from 'lucide-react';
import {
  useCreateTestPanelInvitation,
  useRevokeTestPanelInvitation,
  useResendTestPanelInvitation,
  useTestPanelAssignments,
  useTestPanelTests,
  useCreateTestPanelInternalAssignment,
  useTestPanelInternalAssignments,
  type InvitationEmailStatus,
  type InvitationStatus,
  type TestPanelAssignment,
} from '../api';
import { useBatches } from '../../batches/api';
const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
const inputClass = 'mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100';
const labelClass = 'block text-sm font-semibold text-slate-700';

const statusStyle: Record<InvitationStatus, string> = {
  invited: 'bg-blue-50 text-blue-700 ring-blue-200',
  accepted: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  expired: 'bg-amber-50 text-amber-700 ring-amber-200',
  revoked: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const emailStyle: Record<InvitationEmailStatus, string> = {
  pending: 'text-amber-700',
  sent: 'text-emerald-700',
  failed: 'text-rose-700',
};

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function InvitationRow({ assignment, onResend, onRevoke, busy }: {
  assignment: TestPanelAssignment;
  onResend: (assignment: TestPanelAssignment) => void;
  onRevoke: (assignment: TestPanelAssignment) => void;
  busy: boolean;
}) {
  const canResend = assignment.status !== 'accepted';
  const canRevoke = assignment.status === 'invited' || assignment.status === 'accepted' || assignment.status === 'expired';
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">{assignment.candidateName}</h3>
          <p className="mt-0.5 break-all text-sm text-slate-500">{assignment.candidateEmail}</p>
          <p className="mt-2 text-sm font-medium text-slate-800">{assignment.test.title}</p>
          <p className="mt-1 text-xs text-slate-500">Assigned {formatDate(assignment.createdAt)} · Expires {formatDate(assignment.expiresAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${statusStyle[assignment.status]}`}>{assignment.status}</span>
          <span className={`inline-flex items-center gap-1 text-xs font-semibold capitalize ${emailStyle[assignment.emailStatus]}`}>
            {assignment.emailStatus === 'sent' ? <CheckCircle2 size={14} /> : assignment.emailStatus === 'failed' ? <AlertCircle size={14} /> : <Clock3 size={14} />}
            Email {assignment.emailStatus}
          </span>
        </div>
      </div>
      {assignment.lastEmailError && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-700">{assignment.lastEmailError}</p>}
      {assignment.acceptedAt && <p className="mt-2 text-xs text-emerald-700">Invitation accepted {formatDate(assignment.acceptedAt)}</p>}
      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {canResend && <button type="button" className={secondaryButton} disabled={busy} onClick={() => onResend(assignment)}><RefreshCw size={14} /> {assignment.status === 'revoked' ? 'Send new invitation' : 'Resend invitation'}</button>}
        {canRevoke && <button type="button" className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50" disabled={busy} onClick={() => onRevoke(assignment)}><Ban size={14} /> Revoke</button>}
      </div>
    </article>
  );
}

export function TestPanelAssignmentsPage() {
  const testsQuery = useTestPanelTests();
  const assignmentsQuery = useTestPanelAssignments();
  const batchesQuery = useBatches();
  const internalAssignmentsQuery = useTestPanelInternalAssignments();
  const createInternalAssignment = useCreateTestPanelInternalAssignment();
  const createInvitation = useCreateTestPanelInvitation();
  const resendInvitation = useResendTestPanelInvitation();
  const revokeInvitation = useRevokeTestPanelInvitation();

  const publishedTests = useMemo(() => (testsQuery.data ?? []).filter((test) => test.status === 'published'), [testsQuery.data]);
  const eligibleBatches = useMemo(
  () => (batchesQuery.data ?? []).filter((batch) => batch.course !== null),
  [batchesQuery.data]
  );
  const [testId, setTestId] = useState('');
  const [candidateName, setCandidateName] = useState('');
  const [internalTestId, setInternalTestId] = useState('');
  const [internalCohortId, setInternalCohortId] = useState('');
  const [candidateEmail, setCandidateEmail] = useState('');
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const busyId = resendInvitation.isPending ? resendInvitation.variables : revokeInvitation.isPending ? revokeInvitation.variables : undefined;
  const pageError = testsQuery.error?.message ?? assignmentsQuery.error?.message ??  batchesQuery.error?.message;

  async function submitInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    try {
      const assignment = await createInvitation.mutateAsync({
        testId,
        candidateName: candidateName.trim(),
        candidateEmail: candidateEmail.trim(),
        expiresInDays,
      });
      setCandidateName('');
      setCandidateEmail('');
      setNotice(assignment.emailStatus === 'sent'
        ? { kind: 'success', message: `Invitation sent to ${assignment.candidateEmail}.` }
        : { kind: 'error', message: assignment.lastEmailError || 'The invitation was saved, but email delivery failed. Check email settings and use Resend.' });
    } catch (error) {
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'Could not create the invitation.' });
    }
  }

  async function handleResend(assignment: TestPanelAssignment) {
    setNotice(null);
    try {
      const updated = await resendInvitation.mutateAsync(assignment.id);
      setNotice(updated.emailStatus === 'sent'
        ? { kind: 'success', message: `A new invitation was sent to ${updated.candidateEmail}. The previous link is no longer valid.` }
        : { kind: 'error', message: updated.lastEmailError || 'Email delivery failed. Please check settings and retry.' });
    } catch (error) {
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'Could not resend invitation.' });
    }
  }

  async function handleRevoke(assignment: TestPanelAssignment) {
    if (!window.confirm(`Revoke the invitation for ${assignment.candidateEmail}? Their invitation link will stop working.`)) return;
    setNotice(null);
    try {
      await revokeInvitation.mutateAsync(assignment.id);
      setNotice({ kind: 'success', message: `Invitation for ${assignment.candidateEmail} was revoked.` });
    } catch (error) {
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'Could not revoke invitation.' });
    }
  }
  async function submitInternalAssignment(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  setNotice(null);

    try {
      await createInternalAssignment.mutateAsync({
      testId: internalTestId,
      cohortId: internalCohortId,
      });

      setInternalTestId('');
      setInternalCohortId('');

      setNotice({
      kind: 'success',
      message: 'Test successfully assigned to the batch.',
      });
    }
    catch (error) {
      setNotice({
      kind: 'error',
      message: error instanceof Error
      ? error.message
      : 'Could not assign the test to the batch.',
    });
    }
  }
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Candidate outreach</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Test Assignments & Invitations</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Invite candidates by email before they register. Each candidate receives a private, expiring link to review and accept the invitation. A full LMS Student account is not created.</p>
        </div>
        <div className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800"><div className="flex items-center gap-2 font-semibold"><ShieldCheck size={17} /> Individual access</div><p className="mt-1 text-xs">One invitation per email and test</p></div>
      </div>

      {pageError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{pageError}</div>}
      {notice && <div role="status" className={`rounded-lg border px-4 py-3 text-sm ${notice.kind === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>{notice.message}</div>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <form onSubmit={(event) => void submitInvitation(event)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center gap-3"><span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Send size={20} /></span><div><h2 className="font-bold text-slate-900">Send a test invitation</h2><p className="text-xs text-slate-500">The candidate does not need an account yet.</p></div></div>
          <div className="space-y-4">
            <label className={labelClass}>Published test
              <select required className={inputClass} value={testId} onChange={(event) => setTestId(event.target.value)}>
                <option value="">Select a published test</option>
                {publishedTests.map((test) => <option key={test.id} value={test.id}>{test.title}</option>)}
              </select>
            </label>
            <label className={labelClass}>Candidate name
              <input required minLength={2} maxLength={100} className={inputClass} value={candidateName} onChange={(event) => setCandidateName(event.target.value)} placeholder="e.g. Priya Sharma" />
            </label>
            <label className={labelClass}>Candidate email
              <input required type="email" maxLength={254} className={inputClass} value={candidateEmail} onChange={(event) => setCandidateEmail(event.target.value)} placeholder="candidate@example.com" />
            </label>
            <label className={labelClass}>Invitation validity
              <select className={inputClass} value={expiresInDays} onChange={(event) => setExpiresInDays(Number(event.target.value))}>
                <option value={1}>1 day</option><option value={3}>3 days</option><option value={7}>7 days</option><option value={14}>14 days</option><option value={30}>30 days</option>
              </select>
            </label>
            <button type="submit" className={`${primaryButton} w-full`} disabled={createInvitation.isPending || !publishedTests.length}>
              {createInvitation.isPending ? 'Creating invitation…' : <><Mail size={16} /> Create assignment & send email</>}
            </button>
            {!publishedTests.length && <p className="text-xs text-amber-700">Publish a test with completed objective-question answer keys before inviting candidates.</p>}
          </div>
          <div className="mt-5 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">The email link verifies access to the recipient's inbox. Candidates will complete the separate lightweight candidate registration step before test-taking is enabled.</div>
        </form>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Invitation history</h2><p className="text-xs text-slate-500">Track email delivery and candidate acceptance.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{assignmentsQuery.data?.length ?? 0} total</span></div>
          {assignmentsQuery.isLoading ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading invitations…</div>
            : assignmentsQuery.data?.length ? <div className="space-y-3">{assignmentsQuery.data.map((assignment) => <InvitationRow key={assignment.id} assignment={assignment} onResend={(item) => void handleResend(item)} onRevoke={(item) => void handleRevoke(item)} busy={busyId === assignment.id} />)}</div>
              : <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center"><Users className="mx-auto text-slate-400" size={28} /><h3 className="mt-3 font-semibold text-slate-900">No invitations yet</h3><p className="mt-1 text-sm text-slate-500">Choose a published test and invite your first candidate by email.</p></div>}
        </div>
      </div>

      {/* Internal Student Batch Assignments */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="rounded-xl bg-indigo-50 p-3 text-indigo-600">
            <Users size={20} />
          </span>
          <div>
            <h2 className="font-bold text-slate-900">
              Assign Test to a Student Batch
            </h2>
            <p className="text-xs text-slate-500">
              Assign a published test to registered students in a batch.
            </p>
          </div>
        </div>

        <form
          onSubmit={(event) => void submitInternalAssignment(event)}
          className="grid gap-4 md:grid-cols-3"
        >
          <label className={labelClass}>
            Published Test
            <select
              required
              className={inputClass}
              value={internalTestId}
              onChange={(event) => setInternalTestId(event.target.value)}
            >
              <option value="">Select a published test</option>
              {publishedTests.map((test) => (
                <option key={test.id} value={test.id}>
                  {test.title}
                </option>
              ))}
            </select>
          </label>

          <label className={labelClass}>
            Student Batch
            <select
              required
              className={inputClass}
              value={internalCohortId}
              onChange={(event) => setInternalCohortId(event.target.value)}
            >
              <option value="">
                {eligibleBatches.length > 0
                  ? 'Select a batch'
                  : 'No eligible batches available'}
              </option>
              {eligibleBatches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.name} ({batch.studentCount} students)
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              className={`${primaryButton} w-full`}
              disabled={
                createInternalAssignment.isPending ||
                !internalTestId ||
                !internalCohortId
              }
            >
              {createInternalAssignment.isPending
                ? 'Assigning...'
                : 'Assign Test to Batch'}
            </button>
          </div>
        </form>

        <div className="mt-6 border-t border-slate-100 pt-5">
          <h3 className="font-bold text-slate-900">
            Internal Batch Assignment History
          </h3>

          {internalAssignmentsQuery.isLoading ? (
            <p className="mt-3 text-sm text-slate-500">
              Loading batch assignments...
            </p>
          ) : internalAssignmentsQuery.error ? (
            <p role="alert" className="mt-3 text-sm text-rose-700">
              {internalAssignmentsQuery.error.message}
            </p>
          ) : internalAssignmentsQuery.data?.length ? (
            <div className="mt-3 space-y-3">
              {internalAssignmentsQuery.data.map((assignment) => (
                <article
                  key={assignment.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-900">
                        {assignment.test.title}
                      </h4>
                      <p className="mt-1 text-sm text-slate-600">
                        Batch: {assignment.cohort.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Course: {eligibleBatches.find(
                          (batch) => batch.id === assignment.cohortId
                        )?.course?.title ?? 'Course information unavailable'}
                      </p>
                    </div>
                    <span className="text-xs text-slate-500">
                      Assigned {formatDate(assignment.createdAt)}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">
              No internal batch assignments yet.
            </p>
          )}
        </div>
      </div>

    </section>
  );
}
