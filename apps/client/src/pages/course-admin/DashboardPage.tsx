import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, ClipboardCheck, GraduationCap, Layers, Plus, TrendingUp } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StatCard } from '../../components/ui/StatCard';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useCourseAdminDashboardStats, useMyCourses } from '../../features/course-admin/hooks';
import { COURSE_ADMIN_DASHBOARD_LINKS } from '../../features/course-admin/dashboard/dashboardNavigation';
import { useBatches } from '../../features/batches/api';

const STATUS_TONE = { draft: 'amber', published: 'green', archived: 'slate' } as const;
const PRIMARY = 'inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700';

export function DashboardPage() {
  const { data: courses = [], isLoading } = useMyCourses();
  const { data: batches = [], isLoading: batchesLoading } = useBatches();
  const { data: stats, isLoading: statsLoading, error: statsError, refetch: refetchStats } = useCourseAdminDashboardStats();

  if (isLoading || batchesLoading) return <PageLoading />;
  const statValue = (value: number | string) => statsError ? '—' : statsLoading ? '…' : value;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Course Admin Dashboard"
        subtitle="Manage academic content and delivery."
        actions={<Link to="/course-admin/courses/new" className={PRIMARY}><Plus size={16} /> New course</Link>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.courses} aria-label="Courses" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={BookOpen} label="Courses" value={String(statValue(stats?.courses ?? 0))} /></Link>
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.activeBatches} aria-label="Active batches" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={Layers} iconClassName="bg-violet-50 text-violet-600" label="Active batches" value={String(statValue(stats?.activeBatches ?? 0))} /></Link>
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.studentsEnrolled} aria-label="Students enrolled" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={GraduationCap} iconClassName="bg-emerald-50 text-emerald-600" label="Students enrolled" value={String(statValue(stats?.studentsEnrolled ?? 0))} /></Link>
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.completion} aria-label="Completion" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={TrendingUp} iconClassName="bg-sky-50 text-sky-600" label="Completion" value={statsError ? '—' : statsLoading ? '…' : `${stats?.completionPercent ?? 0}%`} /></Link>
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.toGrade} aria-label="To grade" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={ClipboardCheck} iconClassName="bg-amber-50 text-amber-600" label="To grade" value={String(statValue(stats?.toGrade ?? 0))} /></Link>
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.classes} aria-label="Classes held and scheduled" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={ClipboardCheck} iconClassName="bg-indigo-50 text-indigo-600" label="Classes held / scheduled" value={statsError ? '—' : statsLoading ? '… / …' : `${stats?.completedClasses ?? 0} / ${stats?.scheduledClasses ?? 0}`} /></Link>
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.classAssignments} aria-label="Class assignments" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={ClipboardCheck} iconClassName="bg-cyan-50 text-cyan-600" label="Class assignments" value={String(statValue(stats?.classAssignments ?? 0))} /></Link>
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.classSubmissions} aria-label="Class submissions" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={ClipboardCheck} iconClassName="bg-rose-50 text-rose-600" label="Class submissions" value={String(statValue(stats?.classSubmissions ?? 0))} /></Link>
        <Link to={COURSE_ADMIN_DASHBOARD_LINKS.classWorkToGrade} aria-label="Class work to grade" className="group block cursor-pointer rounded-xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><StatCard icon={ClipboardCheck} iconClassName="bg-orange-50 text-orange-600" label="Class work to grade" value={String(statValue(stats?.classWorkToGrade ?? 0))} /></Link>
      </div>
      {statsError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Dashboard statistics could not be loaded. <button type="button" className="font-medium underline" onClick={() => void refetchStats()}>Try again</button></p>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Course Management</h2>
            <Link to="/course-admin/courses" className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">All courses <ArrowRight size={13} /></Link>
          </div>
          {courses.length === 0 ? (
            <p className="text-sm text-slate-500">No courses yet — create your first course.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {courses.slice(0, 5).map((c) => {
                const courseBatches = batches.filter((b) => b.course?.id === c.id).length;
                return (
                  <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">{c.title}</p>
                      <p className="text-xs text-slate-500">{c.syllabus.length} modules · {courseBatches} batch{courseBatches === 1 ? '' : 'es'} · {c.stats.enrolledCount} students</p>
                      <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge>
                    </div>
                    <Link to={`/course-admin/courses/${c.id}/edit`} className="shrink-0 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200">Manage</Link>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Batch progress</h2>
            <Link to="/course-admin/batches" className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">All batches <ArrowRight size={13} /></Link>
          </div>
          {batches.length === 0 ? (
            <p className="text-sm text-slate-500">No batches are running your courses yet. Create one from the Batches page.</p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-100">
              {batches.slice(0, 6).map((b) => (
                <div key={b.id} className="py-2.5">
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium text-slate-800">{b.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">{b.studentCount} students · {b.progressPercent}%</span>
                  </div>
                  <p className="mb-1 truncate text-xs text-slate-500">{b.course?.title} · Trainer: {b.trainer?.name ?? '—'}</p>
                  <ProgressBar percent={b.progressPercent} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
