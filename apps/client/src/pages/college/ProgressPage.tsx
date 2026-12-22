import { useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StatCard } from '../../components/ui/StatCard';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import { useCollegeProgress, type ReportFilter } from '../../features/college/api';
import { ReportFilters } from '../../features/college/ReportFilters';

export function ProgressPage() {
  const [filter, setFilter] = useState<ReportFilter>({});
  const query = useCollegeProgress(filter);
  const rows = query.data ?? [];
  const stats = useMemo(() => {
    const complete = rows.filter((r) => r.isComplete).length;
    const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.progressPercent, 0) / rows.length) : 0;
    return { complete, avg, certified: rows.filter((r) => r.certificateIssued).length };
  }, [rows]);

  return (
    <div>
      <PageHeader
        title="Progress Reports"
        subtitle="Lesson completion per student and course (online: lessons watched/read · offline: sessions attended)."
        actions={
          <Button variant="secondary" disabled={!rows.length} onClick={() => void exportRowsToExcel(rows.map((r) => ({ name: r.name, email: r.email, course: r.courseTitle, batch: r.batchNames.join(', '), lessons: `${r.modulesCompleted}/${r.modulesTotal}`, progress: r.progressPercent, completed: r.isComplete ? 'yes' : 'no', certificate: r.certificateIssued ? 'issued' : '' })), 'Progress', 'college-progress.xlsx')}>
            Export Excel
          </Button>
        }
      />
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={TrendingUp} label="Average progress" value={`${stats.avg}%`} />
        <StatCard icon={TrendingUp} iconClassName="bg-emerald-50 text-emerald-600" label="Completed enrollments" value={`${stats.complete} / ${rows.length}`} />
        <StatCard icon={TrendingUp} iconClassName="bg-violet-50 text-violet-600" label="Certificates issued" value={String(stats.certified)} />
      </div>
      <Card>
        <ReportFilters value={filter} onChange={setFilter} onRefresh={() => void query.refetch()} refreshing={query.isFetching} />
        <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
          {rows.length === 0 ? (
            <EmptyState icon={<TrendingUp size={24} />} title="No enrollments for these filters" />
          ) : (
            <div className="max-h-[600px] overflow-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="sticky top-0 border-b border-slate-100 bg-white text-left text-xs font-semibold text-slate-500">
                  <tr><th className="py-2 pr-3">Student</th><th className="px-3 py-2">Course</th><th className="px-3 py-2">Batch</th><th className="px-3 py-2">Progress</th><th className="px-3 py-2">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={`${r.courseId}-${r.studentId}`}>
                      <td className="py-2 pr-3"><p className="font-medium text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.email}</p></td>
                      <td className="px-3 py-2 text-slate-600">{r.courseTitle}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{r.batchNames.join(', ') || '—'}</td>
                      <td className="w-44 px-3 py-2"><div className="mb-1 text-xs text-slate-600">{r.progressPercent}% · {r.modulesCompleted}/{r.modulesTotal}</div><ProgressBar percent={r.progressPercent} colorClassName={r.isComplete ? 'bg-emerald-500' : 'bg-blue-600'} /></td>
                      <td className="px-3 py-2">{r.certificateIssued ? <Badge tone="green">Certified</Badge> : r.isComplete ? <Badge tone="blue">Completed</Badge> : <Badge tone="slate">In progress</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
