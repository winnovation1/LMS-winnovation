import type { CourseAdminCourseDto, CourseStatus } from '@forge-loom/shared-types';

// Pure dashboard figures, derived only from GET /api/courses/mine (the
// course admin's own courses with their real enrollment stats). No trends or
// estimates: everything shown is a count or sum of what the server returned.

export type StatusFilter = 'all' | CourseStatus;

export interface DashboardSummary {
  total: number;
  byStatus: Record<CourseStatus, number>;
  /** Active + completed enrollments across all courses. */
  enrolled: number;
  completed: number;
  /** Whole percent of enrolled students who completed; null with no enrollments. */
  completionRate: number | null;
  /** Revenue per currency (currency is per course), largest first. */
  revenue: { currency: string; amount: number }[];
}

export function summarizeCourses(courses: CourseAdminCourseDto[]): DashboardSummary {
  const byStatus: Record<CourseStatus, number> = { draft: 0, published: 0, archived: 0 };
  const revenue = new Map<string, number>();
  let enrolled = 0;
  let completed = 0;

  for (const course of courses) {
    byStatus[course.status] += 1;
    enrolled += course.stats.enrolledCount;
    completed += course.stats.completedCount;
    const currency = course.currency.trim().toUpperCase() || 'INR';
    revenue.set(currency, (revenue.get(currency) ?? 0) + course.stats.revenue);
  }

  return {
    total: courses.length,
    byStatus,
    enrolled,
    completed,
    completionRate: enrolled > 0 ? Math.round((completed / enrolled) * 100) : null,
    revenue: [...revenue]
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => b.amount - a.amount),
  };
}

/** Whole-unit money, e.g. "₹5,000"; falls back on unknown currency codes. */
export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

/** Total revenue as one string: one amount per currency ("₹0" when there's none). */
export function formatRevenue(revenue: DashboardSummary['revenue']): string {
  const earning = revenue.filter((r) => r.amount > 0);
  if (earning.length === 0) return formatMoney(0, revenue[0]?.currency ?? 'INR');
  return earning.map((r) => formatMoney(r.amount, r.currency)).join(' + ');
}

/** Per-course completion as shown in the list: "—" when nobody is enrolled. */
export function completionLabel(course: CourseAdminCourseDto): string {
  const percent = completionPercent(course);
  return percent === null ? '—' : `${percent}%`;
}

/** Per-course completion percent, or null when nobody is enrolled. */
export function completionPercent(course: CourseAdminCourseDto): number | null {
  const { enrolledCount, completedCount } = course.stats;
  return enrolledCount > 0 ? Math.round((completedCount / enrolledCount) * 100) : null;
}

/** Tab + search filtering for the course list. */
export function filterCourses(
  courses: CourseAdminCourseDto[],
  status: StatusFilter,
  search: string
): CourseAdminCourseDto[] {
  const byStatus = status === 'all' ? courses : courses.filter((c) => c.status === status);
  const q = search.trim().toLowerCase();
  if (!q) return byStatus;
  return byStatus.filter(
    (c) =>
      c.title.toLowerCase().includes(q) ||
      (c.description ?? '').toLowerCase().includes(q) ||
      (c.trainerEmail ?? '').toLowerCase().includes(q)
  );
}

/** Most recently edited first. */
export function recentlyUpdated(
  courses: CourseAdminCourseDto[],
  limit = 3
): CourseAdminCourseDto[] {
  return [...courses]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, limit);
}

/**
 * Courses whose roster is worth opening: those with enrolled students, the
 * most students first. Drafts never have students.
 */
export function coursesWithStudents(
  courses: CourseAdminCourseDto[],
  limit = 3
): CourseAdminCourseDto[] {
  return courses
    .filter((c) => c.stats.enrolledCount > 0)
    .sort((a, b) => b.stats.enrolledCount - a.stats.enrolledCount)
    .slice(0, limit);
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** "3 days ago", "just now". */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((now.getTime() - Date.parse(iso)) / 1000);
  if (!Number.isFinite(seconds) || seconds < 60) return 'just now';
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, size] of RELATIVE_UNITS) {
    if (seconds >= size) return format.format(-Math.floor(seconds / size), unit);
  }
  return 'just now';
}

/** "Good morning" etc., from the viewer's local clock. */
export function greeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Badge, dot and bar colours per course status. */
export const STATUS_STYLE: Record<
  CourseStatus,
  { label: string; dot: string; pill: string; bar: string }
> = {
  draft: {
    label: 'Draft',
    dot: 'bg-slate-400',
    pill: 'bg-slate-100 text-slate-700 ring-slate-200',
    bar: 'bg-slate-300',
  },
  published: {
    label: 'Published',
    dot: 'bg-emerald-500',
    pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    bar: 'bg-emerald-500',
  },
  archived: {
    label: 'Archived',
    dot: 'bg-amber-500',
    pill: 'bg-amber-50 text-amber-800 ring-amber-200',
    bar: 'bg-amber-400',
  },
};
