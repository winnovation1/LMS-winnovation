import { BookOpen } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { useCollegeCourses } from '../../features/college/api';

export function CoursesPage() {
  const query = useCollegeCourses();
  return (
    <div>
      <PageHeader title="Courses" subtitle="Courses your students are enrolled in — trainers, enrollments and completion." />
      <Card>
        <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
          {(query.data ?? []).length === 0 ? (
            <EmptyState icon={<BookOpen size={26} />} title="No enrollments yet" description="Courses appear here once your students are enrolled." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Course</th>
                    <th className="px-3 py-2">Trainer</th>
                    <th className="px-3 py-2">Students</th>
                    <th className="px-3 py-2">Completed</th>
                    <th className="px-3 py-2">Batches</th>
                    <th className="px-3 py-2">Avg progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(query.data ?? []).map((c) => (
                    <tr key={c.courseId}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-800">{c.title}</p>
                        <div className="mt-0.5 flex gap-1"><Badge tone={c.deliveryMode === 'offline' ? 'purple' : 'blue'}>{c.deliveryMode}</Badge>{c.status !== 'published' && <Badge tone="slate">{c.status}</Badge>}</div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{c.trainer?.name ?? '—'}</td>
                      <td className="px-3 py-2.5 text-slate-700">{c.studentsEnrolled}</td>
                      <td className="px-3 py-2.5 text-slate-700">{c.completed}</td>
                      <td className="px-3 py-2.5 text-slate-700">{c.batches}</td>
                      <td className="w-40 px-3 py-2.5"><div className="mb-1 text-xs text-slate-500">{c.averageProgress}%</div><ProgressBar percent={c.averageProgress} colorClassName="bg-emerald-500" /></td>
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
