import { Link } from 'react-router-dom';
import { Award, ArrowRight } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useMyCourses } from '../../features/course-admin/hooks';
import { useBatches } from '../../features/batches/api';

export function ProgressPage() {
  const { data: courses = [], isLoading } = useMyCourses();
  const { data: batches = [], isLoading: batchesLoading } = useBatches();
  if (isLoading || batchesLoading) return <PageLoading />;

  return (
    <div className="space-y-6">
      <PageHeader title="Progress & Certificates" subtitle="Course-wise and batch-wise completion. Open a course to see each student and issue certificates." />
      <Card>
        <h2 className="mb-4 font-semibold text-slate-900">Course-wise</h2>
        {courses.length === 0 ? (
          <EmptyState title="No courses yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Course</th>
                  <th className="px-3 py-2">Enrolled</th>
                  <th className="px-3 py-2">Completed</th>
                  <th className="px-3 py-2">Completion</th>
                  <th className="py-2 pl-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courses.map((c) => {
                  const pct = c.stats.enrolledCount ? Math.round((c.stats.completedCount / c.stats.enrolledCount) * 100) : 0;
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-800">{c.title}</td>
                      <td className="px-3 py-2.5">{c.stats.enrolledCount}</td>
                      <td className="px-3 py-2.5">{c.stats.completedCount}</td>
                      <td className="w-40 px-3 py-2.5"><div className="mb-1 text-xs text-slate-500">{pct}%</div><ProgressBar percent={pct} colorClassName="bg-emerald-500" /></td>
                      <td className="py-2.5 pl-3 text-right">
                        <Link to={`/course-admin/courses/${c.id}/students`} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50">
                          <Award size={13} /> Students & certificates <ArrowRight size={12} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold text-slate-900">Batch-wise</h2>
        {batches.length === 0 ? (
          <EmptyState title="No batches on your courses yet" />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {batches.map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 p-3">
                <div className="mb-1 flex justify-between gap-2 text-sm">
                  <span className="truncate font-medium text-slate-800">{b.name}</span>
                  <span className="text-xs text-slate-500">{b.progressPercent}%</span>
                </div>
                <p className="mb-2 truncate text-xs text-slate-500">{b.course?.title} · {b.studentCount} students · Trainer {b.trainer?.name ?? '—'}</p>
                <ProgressBar percent={b.progressPercent} />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
