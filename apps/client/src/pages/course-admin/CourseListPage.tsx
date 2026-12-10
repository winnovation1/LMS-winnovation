import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Plus,
  RotateCcw,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useCourseAdminProfile, useMyCourses } from '../../features/course-admin/hooks';
import {
  coursesWithStudents,
  filterCourses,
  formatRevenue,
  greeting,
  recentlyUpdated,
  summarizeCourses,
  type StatusFilter,
} from '../../features/course-admin/dashboard/dashboardStats';
import {
  KpiCard,
  QuickActions,
  RecentCourses,
  RosterShortcuts,
  StatusBar,
} from '../../features/course-admin/dashboard/DashboardWidgets';
import { CourseRow } from '../../features/course-admin/dashboard/CourseRow';
import { Skeleton, StatCardSkeleton } from '../../components/ui/Skeleton';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { useUrlSearchQuery } from '../../lib/useUrlSearchQuery';

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
];

const RECENT_LIMIT = 3;

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#2161F5] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(33,97,245,0.6)] transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2161F5] focus-visible:ring-offset-2';

/**
 * The course admin's home: a welcome header, KPIs, the course list (tabs,
 * search, per-course actions) and side panels. Every figure comes from
 * GET /api/courses/mine; nothing is estimated or invented.
 */
export function CourseListPage() {
  const { user } = useAuth();
  const { data: profile } = useCourseAdminProfile();
  const { data: courses, isLoading, error, refetch, isFetching } = useMyCourses();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useUrlSearchQuery();
  const listRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const summary = useMemo(() => summarizeCourses(courses ?? []), [courses]);
  const filtered = useMemo(
    () => filterCourses(courses ?? [], filter, search),
    [courses, filter, search]
  );
  const recent = useMemo(() => recentlyUpdated(courses ?? [], RECENT_LIMIT), [courses]);
  const rosters = useMemo(() => coursesWithStudents(courses ?? []), [courses]);

  // The profile name when it has loaded; the account handle meanwhile.
  const name = profile?.name?.trim() || user?.email.split('@')[0] || 'there';

  function goToCourseList() {
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    searchRef.current?.focus({ preventScroll: true });
  }

  const header = (
    <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#2161F5]">
          Curriculum studio
        </p>
        <h1 className="mt-0.5 text-[26px] font-extrabold tracking-tight text-[#15213D] sm:text-[32px]">
          {greeting()}, <span className="break-words">{name}</span>
        </h1>
        <p className="mt-1 text-[14px] text-[#617594]">
          Build courses, track enrollments and issue certificates — all in one place.
        </p>
      </div>
      <Link to="/course-admin/courses/new" className={`${PRIMARY_BUTTON} shrink-0`}>
        <Plus size={17} aria-hidden /> Create new course
      </Link>
    </section>
  );

  if (isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-6">
        {header}
        <DashboardSkeleton />
      </div>
    );
  }

  if (error && !courses) {
    return (
      <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-6">
        {header}
        <section
          role="alert"
          className="forge-dashboard-card mx-auto flex w-full max-w-xl flex-col items-center px-6 py-10 text-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600">
            <AlertTriangle size={22} aria-hidden />
          </span>
          <h2 className="mt-3 text-lg font-bold text-[#15213D]">Couldn&apos;t load your courses</h2>
          <p className="mt-1 max-w-md text-sm text-[#617594]">
            {apiErrorMessage(error, 'Something went wrong. Please try again.')}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className={`${PRIMARY_BUTTON} mt-5 disabled:opacity-60`}
          >
            <RotateCcw size={15} aria-hidden /> {isFetching ? 'Retrying…' : 'Try again'}
          </button>
        </section>
      </div>
    );
  }

  const hasCourses = summary.total > 0;

  return (
    <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-6">
      {header}

      <section
        aria-label="Course statistics"
        className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          tone="blue"
          icon={<BookOpen size={19} />}
          label="Total courses"
          value={String(summary.total)}
          hint={`${summary.byStatus.published} published · ${summary.byStatus.draft} draft · ${summary.byStatus.archived} archived`}
          footer={<StatusBar summary={summary} />}
        />
        <KpiCard
          tone="violet"
          icon={<Users size={19} />}
          label="Students enrolled"
          value={String(summary.enrolled)}
          hint="Active and completed enrollments"
        />
        <KpiCard
          tone="emerald"
          icon={<Award size={19} />}
          label="Course completions"
          value={String(summary.completed)}
          hint={
            summary.completionRate === null
              ? 'No enrollments yet'
              : `${summary.completionRate}% of enrolled students`
          }
          footer={
            summary.completionRate !== null ? (
              <div
                className="h-1.5 overflow-hidden rounded-full bg-emerald-100/70"
                role="img"
                aria-label={`${summary.completionRate}% of enrolled students completed`}
              >
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${summary.completionRate}%` }}
                />
              </div>
            ) : undefined
          }
        />
        <KpiCard
          tone="amber"
          icon={<Wallet size={19} />}
          label="Revenue"
          value={formatRevenue(summary.revenue)}
          hint="From paid enrollments"
        />
      </section>

      {!hasCourses ? (
        <EmptyDashboard />
      ) : (
        // items-start: each column keeps its natural height, so a short course
        // list isn't stretched to the side column's height (no empty panel).
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_330px]">
          <section
            ref={listRef}
            aria-labelledby="my-courses-heading"
            className="forge-dashboard-card min-w-0 scroll-mt-6 p-5 sm:p-6"
          >
            <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <h2 id="my-courses-heading" className="text-[18px] font-bold text-[#15213D]">
                  My courses
                </h2>
                <div
                  role="group"
                  aria-label="Filter by status"
                  className="flex max-w-full gap-1 overflow-x-auto rounded-full border border-slate-200/80 bg-slate-50/80 p-1"
                >
                  {FILTERS.map((option) => {
                    const count =
                      option.value === 'all' ? summary.total : summary.byStatus[option.value];
                    const active = filter === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFilter(option.value)}
                        className={`shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2161F5] ${
                          active
                            ? 'bg-white text-[#2161F5] shadow-sm ring-1 ring-blue-100'
                            : 'text-[#617594] hover:text-[#15213D]'
                        }`}
                      >
                        {option.label} <span className="tabular-nums">({count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="relative w-full lg:w-64">
                <Search
                  size={15}
                  aria-hidden
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  ref={searchRef}
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by title or trainer"
                  aria-label="Search courses by title, description or trainer"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-[#15213D] placeholder:text-slate-400 focus:border-[#2161F5] focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-10 text-center">
                <p className="text-sm font-medium text-[#15213D]">
                  {search.trim()
                    ? `No courses match “${search.trim()}”.`
                    : `No ${filter === 'all' ? '' : `${filter} `}courses yet.`}
                </p>
                {(search.trim() || filter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setFilter('all');
                    }}
                    className="mt-2 rounded text-sm font-medium text-[#2161F5] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2161F5]"
                  >
                    Show all courses
                  </button>
                )}
              </div>
            ) : (
              <ul className="flex flex-col gap-3" aria-label={`${filtered.length} courses`}>
                {filtered.map((course) => (
                  <CourseRow key={course.id} course={course} />
                ))}
              </ul>
            )}
          </section>

          {/* Side-by-side on tablets, a sticky column on wide screens. */}
          <aside
            className="grid min-w-0 grid-cols-1 gap-5 md:grid-cols-2 xl:sticky xl:top-6 xl:grid-cols-1"
            aria-label="Dashboard shortcuts"
          >
            <QuickActions onManageCourses={goToCourseList} />
            <RosterShortcuts courses={rosters} />
            {/* With 3 or fewer courses the list already shows them all. */}
            {summary.total > RECENT_LIMIT && <RecentCourses courses={recent} />}
          </aside>
        </div>
      )}
    </div>
  );
}

function EmptyDashboard() {
  return (
    <section className="forge-dashboard-card flex flex-col items-center px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EAF2FF] to-[#DDE9FF] text-[#2161F5]">
        <BookOpen size={26} aria-hidden />
      </span>
      <h2 className="mt-4 text-lg font-bold text-[#15213D]">Create your first course</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-[#617594]">
        Add the details and a day-by-day syllabus. It stays a private draft until you publish it to
        the student catalog.
      </p>
      <Link to="/course-admin/courses/new" className={`${PRIMARY_BUTTON} mt-6`}>
        <Plus size={17} aria-hidden /> Create new course
      </Link>
    </section>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your dashboard" className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="forge-dashboard-card flex flex-col gap-4 p-6">
          <Skeleton className="h-6 w-48 rounded-md" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-11 w-11 rounded-xl" />
              <div className="flex-1">
                <Skeleton className="h-4 w-1/2 rounded-md" />
                <Skeleton className="mt-2 h-3 w-1/3 rounded-md" />
              </div>
            </div>
          ))}
        </div>
        <div className="forge-dashboard-card hidden flex-col gap-3 p-6 xl:flex">
          <Skeleton className="h-5 w-32 rounded-md" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
