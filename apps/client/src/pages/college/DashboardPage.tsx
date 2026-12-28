import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, BookOpen, ClipboardCheck, GraduationCap, Layers, UserCheck, UserRoundCog } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StatCard } from '../../components/ui/StatCard';
import { PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { useBatches } from '../../features/batches/api';
import { BatchDetailModal } from '../../features/batches/BatchDetailModal';
import { batchStatus } from '../../features/batches/format';
import { errorText } from '../../features/batches/errorText';
import { useCollegeRequests, useCollegeSummary, useDecideRequest } from '../../features/college/api';
import { useCollegePlacements } from '../../features/college/data';

const LINK = 'inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline';

export function DashboardPage() {
  const summary = useCollegeSummary();
  const batches = useBatches();
  const requests = useCollegeRequests('pending');
  const placements = useCollegePlacements();
  const decide = useDecideRequest();
  const [openBatch, setOpenBatch] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const s = summary.data;
  const activeBatches = (batches.data ?? []).filter(
    (b) =>
      b.status === 'active' &&
      batchStatus(b.startDate, b.endDate, new Date(), b.status).label !== 'Ended'
  );

  function decideRequest(requestId: string, decision: 'approved' | 'rejected', label: string) {
    setActionMessage(null);
    setBusyId(requestId);
    decide.mutate(
      { requestId, decision },
      {
        onSuccess: () => setActionMessage({ ok: true, text: `${label} ${decision}.` }),
        onError: (err) => setActionMessage({ ok: false, text: errorText(err, 'The decision could not be saved.') }),
        onSettled: () => setBusyId(null),
      }
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="College Dashboard" subtitle="Manage and monitor your institution's academic activities." />

      <QueryState isLoading={summary.isLoading} error={summary.error} onRetry={() => void summary.refetch()}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Link to="/college/students"><StatCard icon={GraduationCap} label="Students" value={String(s?.students ?? 0)} /></Link>
          <Link to="/college/batches"><StatCard icon={Layers} iconClassName="bg-violet-50 text-violet-600" label="Batches" value={String(s?.batches ?? 0)} /></Link>
          <Link to="/college/courses"><StatCard icon={BookOpen} iconClassName="bg-sky-50 text-sky-600" label="Courses" value={String(s?.courses ?? 0)} /></Link>
          <Link to="/college/faculty"><StatCard icon={UserRoundCog} iconClassName="bg-emerald-50 text-emerald-600" label="Faculty" value={String(s?.faculty ?? 0)} /></Link>
          <Link to="/college/requests"><StatCard icon={UserCheck} iconClassName="bg-amber-50 text-amber-600" label="Pending Requests" value={String(s?.pendingRequests ?? 0)} /></Link>
          <Link to="/college/attendance"><StatCard icon={ClipboardCheck} iconClassName="bg-indigo-50 text-indigo-600" label="Scheduled classes" value={String(s?.scheduledClasses ?? 0)} /></Link>
          <Link to="/college/attendance"><StatCard icon={ClipboardCheck} iconClassName="bg-cyan-50 text-cyan-600" label="Completed classes" value={String(s?.completedClasses ?? 0)} /></Link>
          <Link to="/college/attendance"><StatCard icon={ClipboardCheck} iconClassName="bg-violet-50 text-violet-600" label="Class assignments" value={String(s?.classWorksPublished ?? 0)} /></Link>
          <Link to="/college/attendance"><StatCard icon={ClipboardCheck} iconClassName="bg-sky-50 text-sky-600" label="Class submissions" value={String(s?.classWorkSubmissions ?? 0)} /></Link>
          <Link to="/college/attendance"><StatCard icon={ClipboardCheck} iconClassName="bg-rose-50 text-rose-600" label="Class work to review" value={String(s?.classWorksToGrade ?? 0)} /></Link>
        </div>
      </QueryState>

      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Active Batches</h2>
          <Link to="/college/batches" className={LINK}>View all <ArrowRight size={14} /></Link>
        </div>
        <QueryState isLoading={batches.isLoading} error={batches.error} onRetry={() => void batches.refetch()}>
          {activeBatches.length === 0 ? (
            <p className="py-4 text-sm text-slate-500">No active batches. Course Admins create batches for courses at your college.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="rounded-l-lg px-3 py-2">Batch</th>
                    <th className="px-3 py-2">Course</th>
                    <th className="px-3 py-2">Students</th>
                    <th className="px-3 py-2">Progress</th>
                    <th className="rounded-r-lg px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeBatches.slice(0, 5).map((b) => (
                    <tr key={b.id}>
                      <td className="px-3 py-2.5 font-medium text-slate-800">{b.name}</td>
                      <td className="px-3 py-2.5 text-slate-600">{b.course?.title ?? '—'}</td>
                      <td className="px-3 py-2.5 text-slate-700">{b.studentCount}</td>
                      <td className="w-44 px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1"><ProgressBar percent={b.progressPercent} colorClassName="bg-emerald-500" /></div>
                          <span className="w-9 text-right text-xs text-slate-600">{b.progressPercent}%</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button type="button" className="text-sm font-medium text-blue-600 hover:underline" onClick={() => setOpenBatch(b.id)}>
                          View details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Enrollment Requests</h2>
            {(requests.data?.length ?? 0) > 0 && <Badge tone="amber">{requests.data?.length} pending</Badge>}
          </div>
          {actionMessage && (
            <p className={`mb-2 rounded-lg px-3 py-2 text-xs ${actionMessage.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
              {actionMessage.text}
            </p>
          )}
          <QueryState isLoading={requests.isLoading} error={requests.error} onRetry={() => void requests.refetch()}>
            {(requests.data ?? []).length === 0 ? (
              <p className="py-3 text-sm text-slate-500">No pending requests.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {(requests.data ?? []).slice(0, 3).map((r) => {
                  const studentName = r.student.studentProfile?.name ?? r.student.email;
                  return (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">{r.course.title}</p>
                        <p className="truncate text-xs text-slate-500">{studentName} · requested by {r.trainer.email}</p>
                      </div>
                      <div className="flex gap-2">
                        <button type="button" disabled={busyId !== null} onClick={() => decideRequest(r.id, 'approved', studentName)} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">
                          {busyId === r.id && decide.variables?.decision === 'approved' ? 'Approving…' : 'Approve'}
                        </button>
                        <button type="button" disabled={busyId !== null} onClick={() => decideRequest(r.id, 'rejected', studentName)} className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50">
                          {busyId === r.id && decide.variables?.decision === 'rejected' ? 'Rejecting…' : 'Reject'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </QueryState>
          <Link to="/college/requests" className={`${LINK} mt-3`}>View all requests</Link>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold text-slate-900">Attendance Overview</h2>
          <QueryState isLoading={summary.isLoading} error={summary.error}>
            {s?.attendancePercent === null || s?.attendancePercent === undefined ? (
              <p className="py-2 text-sm text-slate-500">Not recorded yet — attendance applies to offline sessions.</p>
            ) : (
              <>
                <p className="text-4xl font-bold text-emerald-700">{s.attendancePercent}%</p>
                <div className="mt-3"><ProgressBar percent={s.attendancePercent} colorClassName="bg-emerald-500" /></div>
              </>
            )}
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Average course progress</p>
                <p className="font-semibold text-slate-800">{s?.averageProgress ?? 0}%</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="flex items-center gap-1 text-xs text-slate-500"><Award size={12} /> Certificates issued</p>
                <p className="font-semibold text-slate-800">{s?.certificatesIssued ?? 0}</p>
              </div>
            </div>
          </QueryState>
          <div className="mt-3 flex flex-wrap gap-4">
            <Link to="/college/attendance" className={LINK}>View attendance report</Link>
            <Link to="/college/progress" className={LINK}>Progress reports</Link>
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 font-semibold text-slate-900">Placements</h2>
        <QueryState isLoading={placements.isLoading} error={placements.error} onRetry={() => void placements.refetch()}>
          {(placements.data ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No placement records yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(placements.data ?? []).map((p) => (
                <span key={p.domain} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">
                  {p.domain}: <b>{p.placements}</b>
                </span>
              ))}
            </div>
          )}
        </QueryState>
      </Card>

      <BatchDetailModal batchId={openBatch} onClose={() => setOpenBatch(null)} canManageMembers={false} />
    </div>
  );
}
