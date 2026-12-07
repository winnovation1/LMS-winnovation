
import { useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import {
  nextPhase,
  useAdminCohorts,
  useAdminUsers,
  useAdvanceCohortPhase,
  useAnalytics,
  useNationalStats,
  useUpdateUserStatus,
} from '../../features/admin/data';
import type { AdminCohort } from '../../features/admin/data';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PageLoading } from '../../components/ui/PageLoading';
import { SimpleLineChart } from '../../components/charts/SimpleLineChart';

const STATUS_BADGE = {
  active: { tone: 'green' as const, label: 'Active' },
  pending_verification: { tone: 'amber' as const, label: 'Pending' },
  suspended: { tone: 'red' as const, label: 'Suspended' },
};

const PHASE_BADGE: Record<AdminCohort['phase'], 'slate' | 'blue' | 'purple'> = {
  Activation: 'slate',
  Bootcamp: 'blue',
  Citadel: 'purple',
};

export function DashboardPage() {
  // All hooks and state declarations are placed before their use.
  const [attendanceDays, setAttendanceDays] = useState(7);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [collegeFilter, setCollegeFilter] = useState('all');

  const { data: stats, isLoading: statsLoading } = useNationalStats();
  const { data: userList, isLoading: usersLoading } = useAdminUsers();
  const { data: cohortList, isLoading: cohortsLoading } = useAdminCohorts();
  const { data: analytics, isLoading: analyticsLoading } = useAnalytics(attendanceDays);

  const updateUserStatus = useUpdateUserStatus();
  const advanceCohortPhase = useAdvanceCohortPhase();

  const trimmedQuery = query.trim().toLowerCase();

  const filteredUsers = (userList ?? []).filter((u) => {
    const matchesSearch =
      !trimmedQuery ||
      u.name.toLowerCase().includes(trimmedQuery) ||
      u.email.toLowerCase().includes(trimmedQuery) ||
      u.role.toLowerCase().includes(trimmedQuery);

    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    const matchesStatus = statusFilter === 'all' || u.status === statusFilter;
    const matchesCollege = collegeFilter === 'all' || u.college === collegeFilter;

    return matchesSearch && matchesRole && matchesStatus && matchesCollege;
  });

  const roles = [...new Set((userList ?? []).map((u) => u.role))];
  const colleges = [...new Set((userList ?? []).map((u) => u.college))];

  if (statsLoading || usersLoading || cohortsLoading || analyticsLoading) {
    return <PageLoading />;
  }

  function toggleSuspend(id: string, currentStatus: string) {
    updateUserStatus.mutate({
      id,
      status: currentStatus === 'suspended' ? 'active' : 'suspended',
    });
  }

  function advanceCohort(id: string, currentPhase: AdminCohort['phase']) {
    advanceCohortPhase.mutate({
      id,
      phase: nextPhase(currentPhase),
    });
  }

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">Forge Admin</h1>
      <p className="mb-6 text-sm text-slate-500">
        Cross-college oversight, user management, and cohort phases.
      </p>

      {/* National statistics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          image="/images/dashboard/colleges.svg"
          label="Colleges"
          value={String(stats?.totalColleges ?? 0)}
        />
        <StatCard
          image="/images/dashboard/students.svg"
          label="Total Students"
          value={String(stats?.totalStudents ?? 0)}
        />
        <StatCard
          image="/images/dashboard/sprint.svg"
          label="Ventures Launched"
          value={String(stats?.venturesLaunched ?? 0)}
        />
        <StatCard
          image="/images/dashboard/placements.svg"
          label="Employability Lift"
          value={
            stats?.employabilityLiftPercent === null ||
            stats?.employabilityLiftPercent === undefined
              ? 'No data yet'
              : `${stats.employabilityLiftPercent}%`
          }
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* User Management */}
        <Card>
          <h2 className="mb-4 font-semibold text-slate-900">User Management</h2>

          <div className="relative mb-4">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <Input
              className="pl-9"
              placeholder="Search by name, email, or role"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {/* User filters */}
          <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              className="rounded-lg border border-slate-200 p-2 text-sm"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="all">All Roles</option>
              {roles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <select
              className="rounded-lg border border-slate-200 p-2 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="pending_verification">Pending</option>
              <option value="suspended">Suspended</option>
            </select>

            <select
              className="rounded-lg border border-slate-200 p-2 text-sm"
              value={collegeFilter}
              onChange={(e) => setCollegeFilter(e.target.value)}
            >
              <option value="all">All Colleges</option>
              {colleges.map((college) => (
                <option key={college} value={college}>
                  {college}
                </option>
              ))}
            </select>
          </div>

          <p className="mb-3 text-xs text-slate-500">
            Showing {filteredUsers.length} of {(userList ?? []).length} users
          </p>

          <div className="flex flex-col divide-y divide-slate-100">
            {filteredUsers.length === 0 ? (
              <p className="py-5 text-center text-sm text-slate-500">
                No users found matching these filters.
              </p>
            ) : (
              filteredUsers.map((user) => {
                const badge = STATUS_BADGE[user.status];

                return (
                  <div
                    key={user.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">
                        {user.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {user.email} · {user.role} · {user.college}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      <Button
                        variant="secondary"
                        disabled={updateUserStatus.isPending}
                        onClick={() => toggleSuspend(user.id, user.status)}
                      >
                        <ShieldCheck size={14} />
                        {user.status === 'suspended' ? 'Reinstate' : 'Suspend'}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* Cohort Management */}
        <Card>
          <h2 className="mb-4 font-semibold text-slate-900">
            Cohort / Phase Management
          </h2>

          <div className="flex flex-col divide-y divide-slate-100">
            {(cohortList ?? []).length === 0 ? (
              <p className="py-5 text-center text-sm text-slate-500">
                No cohorts available.
              </p>
            ) : (
              (cohortList ?? []).map((cohort) => (
                <div
                  key={cohort.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-800">
                      {cohort.name}
                    </p>
                    <p className="text-xs text-slate-500">{cohort.college}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge tone={PHASE_BADGE[cohort.phase]}>
                      {cohort.phase}
                    </Badge>
                    <Button
                      variant="secondary"
                      disabled={
                        cohort.phase === 'Citadel' ||
                        advanceCohortPhase.isPending
                      }
                      onClick={() => advanceCohort(cohort.id, cohort.phase)}
                    >
                      Advance
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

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
    </div>
  );
}
