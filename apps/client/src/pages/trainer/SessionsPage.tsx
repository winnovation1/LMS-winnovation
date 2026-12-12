import { Link } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { CalendarCheck, ClipboardCheck, Laptop } from 'lucide-react';
import type { CourseSessionDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { apiRequest } from '../../lib/apiClient';
import { useTeachingCourses } from '../../features/trainer/hooks';
import { formatDate } from '../../features/batches/format';

const STATUS_TONE = { scheduled: 'blue', completed: 'green', cancelled: 'red' } as const;

export function SessionsPage() {
  const { data: courses = [], isLoading } = useTeachingCourses();
  const offline = courses.filter((c) => c.deliveryMode === 'offline');
  const sessionQueries = useQueries({
    queries: offline.map((course) => ({
      queryKey: ['trainer', 'sessions', course.id],
      queryFn: () =>
        apiRequest<{ sessions: CourseSessionDto[] }>(`/api/courses/${course.id}/sessions`).then((r) => r.sessions),
    })),
  });

  if (isLoading || sessionQueries.some((q) => q.isLoading)) return <PageLoading />;

  const today = new Date().toDateString();
  const all = offline.flatMap((course, i) =>
    (sessionQueries[i]?.data ?? []).map((s) => ({ ...s, courseTitle: course.title }))
  );
  const todays = all.filter((s) => new Date(s.scheduledDate).toDateString() === today && s.status !== 'cancelled');

  return (
    <div className="space-y-6">
      <PageHeader title="Sessions & Attendance" subtitle="Offline class sessions. Mark attendance one by one, in bulk, or import an Excel sheet." />

      <Card>
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900"><CalendarCheck size={17} /> Today</h2>
        {todays.length === 0 ? (
          <p className="text-sm text-slate-500">No sessions scheduled for today.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {todays.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="text-sm font-medium text-slate-800">{s.courseTitle} — Day {s.dayNumber}</p>
                  <Badge tone={STATUS_TONE[s.status]}>{s.status}</Badge>
                </div>
                <Link to={`/trainer/courses/${s.courseId}?attendance=next`} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
                  <ClipboardCheck size={13} /> {s.status === 'completed' ? 'Edit attendance' : 'Take attendance'}
                </Link>
              </div>
            ))}
          </div>
        )}
      </Card>

      {offline.length === 0 ? (
        <EmptyState icon={<Laptop size={26} />} title="No offline courses" description="Attendance applies to offline courses. Online course progress is tracked from lesson completion." />
      ) : (
        offline.map((course, i) => {
          const sessions = sessionQueries[i]?.data ?? [];
          const held = sessions.filter((s) => s.status === 'completed').length;
          const upcoming = sessions.filter((s) => s.status === 'scheduled');
          return (
            <Card key={course.id}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">{course.title}</h2>
                  <p className="text-xs text-slate-500">{held} of {sessions.length} sessions held · next: {upcoming[0] ? `Day ${upcoming[0].dayNumber}, ${formatDate(upcoming[0].scheduledDate)}` : 'none'}</p>
                </div>
                <Link to={`/trainer/courses/${course.id}`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">Open session calendar</Link>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sessions.map((s) => (
                  <Link key={s.id} to={`/trainer/courses/${course.id}`} title={formatDate(s.scheduledDate)} className={`rounded-md px-2 py-1 text-xs font-medium ${s.status === 'completed' ? 'bg-emerald-50 text-emerald-700' : s.status === 'cancelled' ? 'bg-red-50 text-red-600 line-through' : 'bg-slate-100 text-slate-600'}`}>
                    Day {s.dayNumber}
                  </Link>
                ))}
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}
