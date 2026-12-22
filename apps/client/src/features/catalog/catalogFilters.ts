import type {
  CatalogPriceFilter,
  CatalogSort,
  CourseDeliveryMode,
  CourseDto,
  EnrollmentDto,
} from '@forge-loom/shared-types';

// Pure catalog logic (filters ↔ URL, access states, card facts) — no React,
// no I/O, unit-tested in catalogFilters.unit.test.ts.

export interface CatalogFilters {
  q: string;
  deliveryMode: CourseDeliveryMode | 'all';
  price: CatalogPriceFilter | 'all';
  sort: CatalogSort;
}

export const DEFAULT_FILTERS: CatalogFilters = {
  q: '',
  deliveryMode: 'all',
  price: 'all',
  sort: 'newest',
};

export const SORT_OPTIONS: { value: CatalogSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'title_asc', label: 'Title (A–Z)' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'duration_asc', label: 'Shortest first' },
];

const SORTS = new Set<string>(SORT_OPTIONS.map((o) => o.value));
export const MAX_SEARCH_LENGTH = 100;

/**
 * Reads filters from the page URL (`?q=&mode=&price=&sort=`), so a search is
 * shareable and survives reload and back/forward. Unknown values fall back to
 * the defaults rather than erroring.
 */
export function filtersFromParams(params: URLSearchParams): CatalogFilters {
  const mode = params.get('mode');
  const price = params.get('price');
  const sort = params.get('sort');
  return {
    q: (params.get('q') ?? '').slice(0, MAX_SEARCH_LENGTH),
    deliveryMode: mode === 'online' || mode === 'offline' ? mode : 'all',
    price: price === 'free' || price === 'paid' ? price : 'all',
    sort: sort && SORTS.has(sort) ? (sort as CatalogSort) : DEFAULT_FILTERS.sort,
  };
}

/** The URL params for some filters: defaults are left out to keep URLs clean. */
export function paramsFromFilters(filters: CatalogFilters): URLSearchParams {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q) params.set('q', q);
  if (filters.deliveryMode !== 'all') params.set('mode', filters.deliveryMode);
  if (filters.price !== 'all') params.set('price', filters.price);
  if (filters.sort !== DEFAULT_FILTERS.sort) params.set('sort', filters.sort);
  return params;
}

export function hasActiveFilters(filters: CatalogFilters): boolean {
  return filters.q.trim() !== '' || filters.deliveryMode !== 'all' || filters.price !== 'all';
}

/** The API query string for one catalog page. */
export function catalogQueryString(
  filters: CatalogFilters,
  limit: number,
  cursor: string | null
): string {
  const params = new URLSearchParams({ limit: String(limit) });
  const q = filters.q.trim();
  if (q) params.set('q', q);
  if (filters.deliveryMode !== 'all') params.set('deliveryMode', filters.deliveryMode);
  if (filters.price !== 'all') params.set('price', filters.price);
  if (filters.sort !== DEFAULT_FILTERS.sort) params.set('sort', filters.sort);
  if (cursor) params.set('cursor', cursor);
  return params.toString();
}

/**
 * The student's relationship to a course, from their enrollments. A student
 * may have several enrollments for one course (e.g. a refund then a new
 * purchase): the one granting the most access wins.
 *  - enrolled / completed: active / completed enrollment — can open lessons.
 *  - pending_payment: checkout started but not paid — no access yet.
 *  - none: never enrolled, or only refunded.
 */
export type CatalogAccessState = 'enrolled' | 'completed' | 'pending_payment' | 'none';

export function accessStateByCourse(
  enrollments: Pick<EnrollmentDto, 'courseId' | 'status'>[]
): Map<string, CatalogAccessState> {
  const rank: Record<CatalogAccessState, number> = {
    none: 0,
    pending_payment: 1,
    enrolled: 2,
    completed: 3,
  };
  const states = new Map<string, CatalogAccessState>();
  for (const enrollment of enrollments) {
    const state: CatalogAccessState =
      enrollment.status === 'active'
        ? 'enrolled'
        : enrollment.status === 'completed'
          ? 'completed'
          : enrollment.status === 'pending_payment'
            ? 'pending_payment'
            : 'none';
    const current = states.get(enrollment.courseId) ?? 'none';
    if (rank[state] > rank[current]) states.set(enrollment.courseId, state);
  }
  return states;
}

export function hasCourseAccess(state: CatalogAccessState): boolean {
  return state === 'enrolled' || state === 'completed';
}

/** The primary action a course card offers. */
export function primaryActionLabel(state: CatalogAccessState, isFree: boolean): string {
  switch (state) {
    case 'enrolled':
      return 'Continue learning';
    case 'completed':
      return 'Review course';
    case 'pending_payment':
      return 'Complete payment';
    default:
      return isFree ? 'Enroll for free' : 'Enroll now';
  }
}

/** "5 days · 20 hours" with singulars handled. */
export function durationLabel(course: Pick<CourseDto, 'durationDays' | 'durationHours'>): string {
  const days = `${course.durationDays} ${course.durationDays === 1 ? 'day' : 'days'}`;
  const hours = `${course.durationHours} ${course.durationHours === 1 ? 'hour' : 'hours'}`;
  return `${days} · ${hours}`;
}

/** "6 lessons · 4 with video" (online) / "6 sessions" (offline). */
export function lessonsLabel(course: Pick<CourseDto, 'deliveryMode' | 'syllabus'>): string {
  const total = course.syllabus.length;
  if (total === 0) return 'Syllabus coming soon';
  if (course.deliveryMode === 'offline') {
    return `${total} ${total === 1 ? 'session' : 'sessions'}`;
  }
  const videos = course.syllabus.filter((day) => day.hasVideo).length;
  const lessons = `${total} ${total === 1 ? 'lesson' : 'lessons'}`;
  return videos > 0 ? `${lessons} · ${videos} with video` : lessons;
}

/** Who teaches it, without exposing anything the server didn't send. */
export function trainerLabel(course: Pick<CourseDto, 'publicInfo' | 'trainerId'>): string {
  const trainer = course.publicInfo?.trainer;
  const assigned = trainer ? trainer.assigned : Boolean(course.trainerId);
  if (!assigned) return 'Trainer to be announced';
  const expertise = trainer?.expertise.filter(Boolean) ?? [];
  return expertise.length > 0
    ? `Trainer assigned · ${expertise.slice(0, 3).join(', ')}`
    : 'Trainer assigned';
}
