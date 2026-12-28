import { useState } from 'react';
import { UserCheck } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { Tabs } from '../../components/ui/Tabs';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { useCollegeRequests, useDecideRequest, type RequestStatus } from '../../features/college/api';
import { errorText } from '../../features/batches/errorText';
import { formatDate } from '../../features/batches/format';

type Tab = RequestStatus | 'all';
const TONE = { pending: 'amber', approved: 'green', rejected: 'red', paid: 'green' } as const;

export function RequestsPage() {
  const [tab, setTab] = useState<Tab>('pending');
  const query = useCollegeRequests(tab);
  const decide = useDecideRequest();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function act(id: string, decision: 'approved' | 'rejected', who: string) {
    setMessage(null);
    setBusyId(id);
    decide.mutate(
      { requestId: id, decision },
      {
        onSuccess: () => setMessage({ ok: true, text: `Request for ${who} ${decision}. The student and trainer were notified.` }),
        onError: (err) => setMessage({ ok: false, text: errorText(err, 'The decision could not be saved.') }),
        onSettled: () => setBusyId(null),
      }
    );
  }

  return (
    <div>
      <PageHeader title="Enrollment Requests" subtitle="Trainers ask to enroll your students in their courses. Approved enrollments are free and give immediate course access." />
      <Card>
        <Tabs<Tab> tabs={[{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All history' }]} value={tab} onChange={(t) => { setTab(t); setMessage(null); }} />
        {message && <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${message.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{message.text}</p>}
        <div className="mt-3">
          <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
            {(query.data ?? []).length === 0 ? (
              <EmptyState icon={<UserCheck size={26} />} title={tab === 'pending' ? 'No pending requests' : 'Nothing here yet'} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Student</th>
                      <th className="px-3 py-2">Course</th>
                      <th className="px-3 py-2">Requested by</th>
                      <th className="px-3 py-2">Requested</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="py-2 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(query.data ?? []).map((r) => {
                      const name = r.student.studentProfile?.name ?? r.student.email;
                      return (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-3"><p className="font-medium text-slate-800">{name}</p><p className="text-xs text-slate-500">{r.student.email}</p></td>
                          <td className="px-3 py-2.5 text-slate-700">{r.course.title}</td>
                          <td className="px-3 py-2.5 text-xs text-slate-600">{r.trainer.email}</td>
                          <td className="px-3 py-2.5 text-xs text-slate-600">{formatDate(r.requestedAt)}{r.decidedAt ? ` · decided ${formatDate(r.decidedAt)}` : ''}</td>
                          <td className="px-3 py-2.5"><Badge tone={TONE[r.status]}>{r.status}</Badge></td>
                          <td className="py-2.5 pl-3 text-right">
                            {r.status === 'pending' ? (
                              <div className="flex justify-end gap-2">
                                <button type="button" disabled={busyId !== null} onClick={() => act(r.id, 'approved', name)} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">{busyId === r.id && decide.variables?.decision === 'approved' ? 'Approving…' : 'Approve'}</button>
                                <button type="button" disabled={busyId !== null} onClick={() => act(r.id, 'rejected', name)} className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50">{busyId === r.id && decide.variables?.decision === 'rejected' ? 'Rejecting…' : 'Reject'}</button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">{r.reviewer ? `by ${r.reviewer.email}` : '—'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </QueryState>
        </div>
      </Card>
    </div>
  );
}
