import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight, Clock, GraduationCap, LayoutList, Plus } from 'lucide-react';
import type { CourseAdminCourseDto, CourseStatus } from '@forge-loom/shared-types';
import { STATUS_STYLE, timeAgo, type DashboardSummary } from './dashboardStats';

// Building blocks of the course admin dashboard. Styling follows the student
// dashboard (forge-dashboard-card surfaces, #15213D / #617594 text, #2161F5
// accent) so the two portals read as one product.

export const FOCUS_RING =
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2161F5] focus-visible:ring-offset-2';

export function StatusBadge({ status }: { status: CourseStatus }) {
  const style = STATUS_STYLE[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ring-1 ring-inset ${style.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden />
      {style.label}
    </span>
  );
}

export type KpiTone = 'blue' | 'violet' | 'emerald' | 'amber';

const KPI_TONES: Record<KpiTone, { card: string; icon: string; glow: string }> = {
  blue: {
    card: 'from-white via-white to-blue-50/80',
    icon: 'from-blue-100 to-blue-50 text-[#2161F5] ring-blue-100',
    glow: 'bg-blue-200/40',
  },
  violet: {
    card: 'from-white via-white to-violet-50/80',
    icon: 'from-violet-100 to-violet-50 text-violet-600 ring-violet-100',
    glow: 'bg-violet-200/40',
  },
  emerald: {
    card: 'from-white via-white to-emerald-50/80',
    icon: 'from-emerald-100 to-emerald-50 text-emerald-600 ring-emerald-100',
    glow: 'bg-emerald-200/40',
  },
  amber: {
    card: 'from-white via-white to-amber-50/80',
    icon: 'from-amber-100 to-amber-50 text-amber-600 ring-amber-100',
    glow: 'bg-amber-200/40',
  },
};

export function KpiCard({
  tone,
  icon,
  label,
  value,
  hint,
  footer,
}: {
  tone: KpiTone;
  icon: ReactNode;
  label: string;
  value: string;
  hint: ReactNode;
  /** Optional real-data detail under the hint, e.g. a status bar. */
  footer?: ReactNode;
}) {
  const style = KPI_TONES[tone];
  return (
    <div
      className={`forge-dashboard-card stat-card relative min-w-0 overflow-hidden bg-gradient-to-br p-5 ${style.card}`}
    >
      {/* Decorative only: a soft colour glow in the corner. */}
      <span
        aria-hidden
        className={`pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full blur-2xl ${style.glow}`}
      />
      <div className="relative flex items-center gap-3">
        <span
          aria-hidden
          className={`stat-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ring-1 ring-inset ${style.icon}`}
        >
          {icon}
        </span>
        <p className="text-[13px] font-semibold text-[#617594]">{label}</p>
      </div>
      <p
        className="relative mt-4 truncate text-[28px] font-extrabold leading-none tracking-tight text-[#15213D]"
        title={value}
      >
        {value}
      </p>
      <p className="relative mt-1.5 text-[12px] text-[#617594]">{hint}</p>
      {footer && <div className="relative mt-3">{footer}</div>}
    </div>
  );
}

/** Proportion of courses per status — real counts only, with a text equivalent. */
export function StatusBar({ summary }: { summary: DashboardSummary }) {
  const statuses: CourseStatus[] = ['published', 'draft', 'archived'];
  if (summary.total === 0) return null;
  return (
    <div
      className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-slate-100"
      role="img"
      aria-label={statuses
        .map((s) => `${summary.byStatus[s]} ${STATUS_STYLE[s].label.toLowerCase()}`)
        .join(', ')}
    >
      {statuses.map((status) =>
        summary.byStatus[status] > 0 ? (
          <span
            key={status}
            className={`rounded-full ${STATUS_STYLE[status].bar}`}
            style={{ width: `${(summary.byStatus[status] / summary.total) * 100}%` }}
          />
        ) : null
      )}
    </div>
  );
}

/** A titled dashboard card that sizes to its content. */
export function Panel({
  title,
  headingId,
  icon,
  children,
}: {
  title: string;
  headingId: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="forge-dashboard-card p-5">
      <div className="mb-3.5 flex items-center gap-2">
        {icon && (
          <span aria-hidden className="text-[#2161F5]">
            {icon}
          </span>
        )}
        <h2 id={headingId} className="text-[15px] font-bold text-[#15213D]">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

/** Only existing destinations: the editor's "new" route and this page's list. */
export function QuickActions({ onManageCourses }: { onManageCourses: () => void }) {
  return (
    <Panel title="Quick actions" headingId="quick-actions-heading">
      <div className="flex flex-col gap-2">
        <Link
          to="/course-admin/courses/new"
          className={`group relative flex items-center gap-3 overflow-hidden rounded-xl bg-gradient-to-r from-[#2161F5] to-[#4F86FF] px-3.5 py-3 text-white shadow-[0_10px_24px_-12px_rgba(33,97,245,0.7)] transition hover:shadow-[0_14px_28px_-12px_rgba(33,97,245,0.8)] ${FOCUS_RING}`}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute -right-6 -top-10 h-24 w-24 rounded-full border border-white/20"
          />
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
            <Plus size={18} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Create course</span>
            <span className="block text-xs text-blue-100">Start a new draft</span>
          </span>
          <ArrowRight
            size={16}
            aria-hidden
            className="transition-transform group-hover:translate-x-0.5"
          />
        </Link>
        <button
          type="button"
          onClick={onManageCourses}
          className={`group flex w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-3 text-left transition hover:border-blue-200 hover:bg-blue-50/50 ${FOCUS_RING}`}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#2161F5]">
            <LayoutList size={18} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-[#15213D]">Manage courses</span>
            <span className="block text-xs text-[#617594]">Edit, publish or archive</span>
          </span>
          <ChevronRight
            size={16}
            aria-hidden
            className="text-slate-400 transition-transform group-hover:translate-x-0.5"
          />
        </button>
      </div>
    </Panel>
  );
}

/**
 * Students & certificates is per course, so this lists the courses that have
 * students (most first), each opening its roster.
 */
export function RosterShortcuts({ courses }: { courses: CourseAdminCourseDto[] }) {
  return (
    <Panel
      title="Students & certificates"
      headingId="rosters-heading"
      icon={<GraduationCap size={16} />}
    >
      {courses.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-3 py-3.5 text-[13px] leading-relaxed text-[#617594]">
          No students yet. Once students join a published course, open its roster here to track
          completion and issue certificates.
        </p>
      ) : (
        <ul className="-mx-1.5 flex flex-col">
          {courses.map((course) => (
            <li key={course.id}>
              <Link
                to={`/course-admin/courses/${course.id}/students`}
                className={`group flex items-center gap-3 rounded-xl px-1.5 py-2 transition hover:bg-blue-50/60 ${FOCUS_RING}`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-100 to-violet-50 text-[13px] font-bold text-violet-700">
                  {course.stats.enrolledCount}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold text-[#15213D]">
                    {course.title}
                  </span>
                  <span className="block text-xs text-[#617594]">
                    {course.stats.enrolledCount === 1 ? 'student' : 'students'} ·{' '}
                    {course.stats.completedCount} completed
                  </span>
                </span>
                <ChevronRight
                  size={16}
                  aria-hidden
                  className="text-slate-400 transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function RecentCourses({ courses }: { courses: CourseAdminCourseDto[] }) {
  return (
    <Panel title="Recently updated" headingId="recent-heading" icon={<Clock size={16} />}>
      <ul className="-mx-1.5 flex flex-col">
        {courses.map((course) => (
          <li key={course.id}>
            <Link
              to={`/course-admin/courses/${course.id}/edit`}
              className={`flex items-center gap-3 rounded-xl px-1.5 py-2 transition hover:bg-blue-50/60 ${FOCUS_RING}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold text-[#15213D]">
                  {course.title}
                </span>
                <time dateTime={course.updatedAt} className="block text-xs text-[#617594]">
                  {timeAgo(course.updatedAt)}
                </time>
              </span>
              <StatusBadge status={course.status} />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
