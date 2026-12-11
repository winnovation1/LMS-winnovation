import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  GraduationCap,
  Layers,
  Plus,
  Presentation,
  UserRoundCheck,
} from 'lucide-react';
import { useAnalytics, useNationalStats } from '../../features/admin/data';
import { useBatches } from '../../features/batches/api';
import { BatchFormModal } from '../../features/batches/BatchFormModal';
import { batchStatus } from '../../features/batches/format';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { PageLoading } from '../../components/ui/PageLoading';
import { LoadError, PageHeader } from '../../components/ui/PageHeader';
import { errorText } from '../../features/batches/errorText';
import { SimpleLineChart } from '../../components/charts/SimpleLineChart';

const STAT_LINKS = 'block rounded-xl transition-transform hover:-translate-y-0.5';

export function DashboardPage() {
  const [attendanceDays, setAttendanceDays] = useState(7);
  const [createOpen, setCreateOpen] = useState(false);

  const { data: stats, isLoading: statsLoading } = useNationalStats();
  const { data: batches = [], isLoading: batchesLoading, error: batchesError } = useBatches();
  const { data: analytics, isLoading: analyticsLoading } = useAnalytics(attendanceDays);

  if (statsLoading || batchesLoading || analyticsLoading) {
    return <PageLoading />;
  }

  const recentBatches = batches.slice(0, 6);

  return (
    <div>
      <PageHeader
        title="Super Admin Dashboard"
        subtitle="Platform overview — users, batches, courses and colleges."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> Create Batch
          </Button>
        }
      />

      {batchesError && <LoadError message={errorText(batchesError, "Couldn't load batches.")} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Link to="/admin/students" className={STAT_LINKS}>
          <StatCard icon={GraduationCap} label="Students" value={String(stats?.totalStudents ?? 0)} />
        </Link>
        <Link to="/admin/batches" className={STAT_LINKS}>
          <StatCard icon={Layers} iconClassName="bg-violet-50 text-violet-600" label="Batches" value={String(stats?.totalBatches ?? 0)} />
        </Link>
        <Link to="/admin/courses" className={STAT_LINKS}>
          <StatCard icon={BookOpen} iconClassName="bg-emerald-50 text-emerald-600" label={`Courses · ${stats?.publishedCourses ?? 0} live`} value={String(stats?.totalCourses ?? 0)} />
        </Link>
        <Link to="/admin/trainers" className={STAT_LINKS}>
          <StatCard icon={Presentation} iconClassName="bg-amber-50 text-amber-600" label="Trainers" value={String(stats?.totalTrainers ?? 0)} />
        </Link>
        <Link to="/admin/mentors" className={STAT_LINKS}>
          <StatCard icon={UserRoundCheck} iconClassName="bg-sky-50 text-sky-600" label="Mentors" value={String(stats?.totalMentors ?? 0)} />
        </Link>
        <Link to="/admin/colleges" className={STAT_LINKS}>
          <StatCard icon={Building2} iconClassName="bg-teal-50 text-teal-600" label="Colleges" value={String(stats?.totalColleges ?? 0)} />
        </Link>
      </div>

      <Card className="mt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Batch Management</h2>
            <p className="text-xs text-slate-500">
              {stats?.activeEnrollments ?? 0} active course enrollments across {batches.length} batches
            </p>
          </div>
          <div className="flex gap-2">
            <Link to="/admin/batches" className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50">
              View all <ArrowRight size={14} />
            </Link>
            <Button onClick={() => setCreateOpen(true)}><Plus size={16} /> Create Batch</Button>
          </div>
        </div>

        {recentBatches.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No batches yet. Create one to connect a course, trainer, mentor and students.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="rounded-l-lg px-3 py-2">Batch</th>
                  <th className="px-3 py-2">Course</th>
                  <th className="px-3 py-2">Trainer</th>
                  <th className="px-3 py-2">Students</th>
                  <th className="px-3 py-2">Progress</th>
                  <th className="rounded-r-lg px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentBatches.map((b) => {
                  const st = batchStatus(b.startDate, b.endDate);
                  return (
                    <tr key={b.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-slate-800">{b.name}</p>
                        <p className="text-xs text-slate-500">{b.collegeName}</p>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{b.course?.title ?? '—'}</td>
                      <td className="px-3 py-2.5 text-slate-600">{b.trainer?.name ?? '—'}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-800">{b.studentCount}</td>
                      <td className="w-36 px-3 py-2.5">
                        <div className="mb-1 text-xs text-slate-500">{b.progressPercent}%</div>
                        <ProgressBar percent={b.progressPercent} />
                      </td>
                      <td className="px-3 py-2.5"><Badge tone={st.tone}>{st.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Analytics */}
      {analytics && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="mb-4 font-semibold text-slate-900">Citadel Funnel</h2>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard
                image="/images/dashboard/students.svg"
                label="Interested"
                value={String(analytics.citadelFunnel.interested)}
              />
              <StatCard
                image="/images/dashboard/colleges.svg"
                label="Teams Formed"
                value={String(analytics.citadelFunnel.teamsFormed)}
              />
              <StatCard
                image="/images/dashboard/sprint.svg"
                label="Sprints Completed"
                value={String(analytics.citadelFunnel.sprintsCompleted)}
              />
              <StatCard
                image="/images/dashboard/tasks.svg"
                label="Investor Access"
                value={String(analytics.citadelFunnel.investorGranted)}
              />
            </div>

            <p className="mt-3 text-xs text-slate-500">
              Course completion rate: {analytics.courseCompletionRatePercent}%
            </p>
          </Card>

          {/* Attendance analytics with date filter */}
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-slate-900">
                Attendance Trend (last {attendanceDays} days)
              </h2>

              <select
                className="rounded-lg border border-slate-200 bg-white p-2 text-sm"
                value={attendanceDays}
                onChange={(e) => setAttendanceDays(Number(e.target.value))}
              >
                <option value={7}>Last 7 Days</option>
                <option value={30}>Last 30 Days</option>
                <option value={90}>Last 90 Days</option>
              </select>
            </div>

            <SimpleLineChart
              points={analytics.attendanceTrend.map((p) => p.ratePercent)}
              labels={analytics.attendanceTrend.map((p) => p.dateLabel)}
            />
          </Card>

          {/* Builder score distribution */}
          <Card className="lg:col-span-2">
            <h2 className="mb-4 font-semibold text-slate-900">
              Builder Score Distribution
            </h2>

            <SimpleLineChart
              points={analytics.scoreDistribution.map((bucket) => {
                const maxCount = Math.max(
                  1,
                  ...analytics.scoreDistribution.map((b) => b.count)
                );
                return (bucket.count / maxCount) * 100;
              })}
              labels={analytics.scoreDistribution.map(
                (bucket) => `${bucket.label} (${bucket.count})`
              )}
            />
          </Card>
        </div>
      )}

      <BatchFormModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
