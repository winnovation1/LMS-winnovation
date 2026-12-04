
import { useMemo, useState } from 'react';
import {
  Building2,
  GraduationCap,
  Search,
  ShieldCheck,
  X,
  Users,
} from 'lucide-react';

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

const PHASE_BADGE: Record<
  AdminCohort['phase'],
  'slate' | 'blue' | 'purple'
> = {
  Activation: 'slate',
  Bootcamp: 'blue',
  Citadel: 'purple',
};

type DirectoryType = 'colleges' | 'students' | null;

export function DashboardPage() {
  const { data: stats, isLoading: statsLoading } = useNationalStats();
  const { data: userList, isLoading: usersLoading } = useAdminUsers();
  const { data: cohortList, isLoading: cohortsLoading } = useAdminCohorts();
  const { data: analytics, isLoading: analyticsLoading } = useAnalytics();

  const updateUserStatus = useUpdateUserStatus();
  const advanceCohortPhase = useAdvanceCohortPhase();

  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState<DirectoryType>(null);
  const [directoryQuery, setDirectoryQuery] = useState('');

  const users = userList ?? [];
  const cohorts = cohortList ?? [];

  // Existing user search
  const trimmedQuery = query.trim().toLowerCase();

  const filteredUsers = trimmedQuery
    ? users.filter(
        (u) =>
          u.name.toLowerCase().includes(trimmedQuery) ||
          u.email.toLowerCase().includes(trimmedQuery) ||
          u.role.toLowerCase().includes(trimmedQuery)
      )
    : users;

  // Get all students from existing admin users data
  const students = useMemo(
    () => users.filter((u) => u.role.toLowerCase() === 'student'),
    [users]
  );

  // Get unique colleges from users and cohorts
  const colleges = useMemo(() => {
    const collegeNames = [
      ...users.map((u) => u.college),
      ...cohorts.map((c) => c.college),
    ];

    return [...new Set(
      collegeNames
        .filter((name) => name && name.trim() !== '')
        .map((name) => name.trim())
    )].sort();
  }, [users, cohorts]);

  // Search inside college/student directory
  const searchDirectory = directoryQuery.trim().toLowerCase();

  const filteredStudents = students.filter(
    (student) =>
      student.name.toLowerCase().includes(searchDirectory) ||
      student.email.toLowerCase().includes(searchDirectory) ||
      student.college.toLowerCase().includes(searchDirectory)
  );

  const filteredColleges = colleges.filter((college) =>
    college.toLowerCase().includes(searchDirectory)
  );

  if (
    statsLoading ||
    usersLoading ||
    cohortsLoading ||
    analyticsLoading
  ) {
    return <PageLoading />;
  }

  function toggleDirectory(type: Exclude<DirectoryType, null>) {
    setDirectory((current) => (current === type ? null : type));
    setDirectoryQuery('');
  }

  function toggleSuspend(id: string, currentStatus: string) {
    updateUserStatus.mutate({
      id,
      status: currentStatus === 'suspended' ? 'active' : 'suspended',
    });
  }

  function advanceCohort(
    id: string,
    currentPhase: AdminCohort['phase']
  ) {
    advanceCohortPhase.mutate({
      id,
      phase: nextPhase(currentPhase),
    });
  }

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">
        Forge Admin
      </h1>

      <p className="mb-6 text-sm text-slate-500">
        Cross-college oversight, user management, and cohort phases.
      </p>

      {/* DASHBOARD STATISTICS */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">

        <div
          role="button"
          tabIndex={0}
          aria-pressed={directory === 'colleges'}
          onClick={() => toggleDirectory('colleges')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleDirectory('colleges');
            }
          }}
          className={`cursor-pointer rounded-xl transition-all hover:-translate-y-1 hover:shadow-md ${
            directory === 'colleges'
              ? 'ring-2 ring-blue-500'
              : ''
          }`}
        >
          <StatCard
            image="/images/dashboard/colleges.svg"
            label="Colleges"
            value={String(stats?.totalColleges ?? 0)}
          />
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-pressed={directory === 'students'}
          onClick={() => toggleDirectory('students')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleDirectory('students');
            }
          }}
          className={`cursor-pointer rounded-xl transition-all hover:-translate-y-1 hover:shadow-md ${
            directory === 'students'
              ? 'ring-2 ring-blue-500'
              : ''
          }`}
        >
          <StatCard
            image="/images/dashboard/students.svg"
            label="Total Students"
            value={String(stats?.totalStudents ?? 0)}
          />
        </div>

        <StatCard
          image="/images/dashboard/sprint.svg"
          label="Ventures Launched"
          value={String(stats?.venturesLaunched ?? 0)}
        />

        <StatCard
          image="/images/dashboard/placements.svg"
          label="Employability Lift"
          value={
            stats?.employabilityLiftPercent == null
              ? 'No data yet'
              : `${stats.employabilityLiftPercent}%`
          }
        />
      </div>

      {/* COLLEGE AND STUDENT DIRECTORY */}
      {directory && (
        <Card className="mt-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-blue-50 p-3">
                {directory === 'colleges' ? (
                  <Building2 className="text-blue-600" size={22} />
                ) : (
                  <GraduationCap className="text-blue-600" size={22} />
                )}
              </div>

              <div>
                <h2 className="font-semibold text-slate-900">
                  {directory === 'colleges'
                    ? 'College Management'
                    : 'Student Management'}
                </h2>

                <p className="text-xs text-slate-500">
                  {directory === 'colleges'
                    ? `${colleges.length} colleges found in loaded user and cohort records`
                    : `${students.length} students found in loaded user records`}
                </p>
              </div>
            </div>

            <Button
              variant="secondary"
              onClick={() => {
                setDirectory(null);
                setDirectoryQuery('');
              }}
            >
              <X size={15} />
              Close
            </Button>
          </div>

          {/* DIRECTORY SEARCH */}
          <div className="relative mb-4">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <Input
              className="pl-9"
              placeholder={
                directory === 'colleges'
                  ? 'Search colleges...'
                  : 'Search students by name, email or college...'
              }
              value={directoryQuery}
              onChange={(e) => setDirectoryQuery(e.target.value)}
            />
          </div>

          {/* COLLEGE DIRECTORY */}
          {directory === 'colleges' && (
            <div className="divide-y divide-slate-100">
              {filteredColleges.length > 0 ? (
                filteredColleges.map((college) => {
                  const collegeUsers = users.filter(
                    (u) => u.college === college
                  );

                  const studentCount = collegeUsers.filter(
                    (u) => u.role.toLowerCase() === 'student'
                  ).length;

                  const teacherCount = collegeUsers.filter(
                    (u) =>
                      ['teacher', 'trainer'].includes(
                        u.role.toLowerCase()
                      )
                  ).length;

                  return (
                    <div
                      key={college}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <div className="rounded-lg bg-blue-50 p-3">
                          <Building2
                            size={20}
                            className="text-blue-600"
                          />
                        </div>

                        <div>
                          <h3 className="text-sm font-semibold text-slate-800">
                            {college}
                          </h3>

                          <p className="text-xs text-slate-500">
                            College / Institution
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-center">
                          <p className="text-lg font-semibold text-slate-800">
                            {studentCount}
                          </p>
                          <p className="text-xs text-slate-500">
                            Students
                          </p>
                        </div>

                        <div className="text-center">
                          <p className="text-lg font-semibold text-slate-800">
                            {teacherCount}
                          </p>
                          <p className="text-xs text-slate-500">
                            Teachers
                          </p>
                        </div>

                        <Badge tone="green">Registered</Badge>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="py-8 text-center text-sm text-slate-500">
                  No colleges found.
                </p>
              )}
            </div>
          )}

          {/* STUDENT DIRECTORY */}
          {directory === 'students' && (
            <div className="divide-y divide-slate-100">
              {filteredStudents.length > 0 ? (
                filteredStudents.map((student) => {
                  const badge = STATUS_BADGE[student.status];

                  return (
                    <div
                      key={student.id}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <div className="rounded-full bg-indigo-50 p-3">
                          <Users
                            size={19}
                            className="text-indigo-600"
                          />
                        </div>

                        <div>
                          <h3 className="text-sm font-semibold text-slate-800">
                            {student.name}
                          </h3>

                          <p className="text-xs text-slate-500">
                            {student.email}
                          </p>

                          <p className="text-xs text-slate-500">
                            {student.college || 'College not assigned'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Badge tone={badge.tone}>
                          {badge.label}
                        </Badge>

                        <Button
                          variant="secondary"
                          onClick={() =>
                            toggleSuspend(student.id, student.status)
                          }
                        >
                          <ShieldCheck size={14} />
                          {student.status === 'suspended'
                            ? 'Reinstate'
                            : 'Suspend'}
                        </Button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="py-8 text-center text-sm text-slate-500">
                  No students found.
                </p>
              )}
            </div>
          )}
        </Card>
      )}

      {/* EXISTING USER AND COHORT MANAGEMENT */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">

        <Card>
          <h2 className="mb-4 font-semibold text-slate-900">
            User Management
          </h2>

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

          <div className="flex flex-col divide-y divide-slate-100">
            {filteredUsers.map((user) => {
              const badge = STATUS_BADGE[user.status];

              return (
                <div
                  key={user.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-800">
                      {user.name}
                    </p>

                    <p className="text-xs text-slate-500">
                      {user.email} · {user.role} · {user.college}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge tone={badge.tone}>
                      {badge.label}
                    </Badge>

                    <Button
                      variant="secondary"
                      onClick={() =>
                        toggleSuspend(user.id, user.status)
                      }
                    >
                      <ShieldCheck size={14} />
                      {user.status === 'suspended'
                        ? 'Reinstate'
                        : 'Suspend'}
                    </Button>
                  </div>
                </div>
              );
            })}

            {filteredUsers.length === 0 && (
              <p className="py-5 text-center text-sm text-slate-500">
                No users found.
              </p>
            )}
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold text-slate-900">
            Cohort / Phase Management
          </h2>

          <div className="flex flex-col divide-y divide-slate-100">
            {cohorts.map((cohort) => (
              <div
                key={cohort.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {cohort.name}
                  </p>

                  <p className="text-xs text-slate-500">
                    {cohort.college}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge tone={PHASE_BADGE[cohort.phase]}>
                    {cohort.phase}
                  </Badge>

                  <Button
                    variant="secondary"
                    disabled={cohort.phase === 'Citadel'}
                    onClick={() =>
                      advanceCohort(cohort.id, cohort.phase)
                    }
                  >
                    Advance
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* ANALYTICS */}
      {analytics && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">

          <Card>
            <h2 className="mb-4 font-semibold text-slate-900">
              Citadel Funnel
            </h2>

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
              Course completion rate:{' '}
              {analytics.courseCompletionRatePercent}%
            </p>
          </Card>

          <Card>
            <h2 className="mb-4 font-semibold text-slate-900">
              Attendance Trend (last 7 days)
            </h2>

            <SimpleLineChart
              points={analytics.attendanceTrend.map(
                (p) => p.ratePercent
              )}
              labels={analytics.attendanceTrend.map(
                (p) => p.dateLabel
              )}
            />
          </Card>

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
