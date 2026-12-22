import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Search, X } from 'lucide-react';
import type { CourseDto } from '@forge-loom/shared-types';
import { useCatalog, useEnroll, useMyEnrollments } from '../../features/student/hooks';
import {
  accessStateByCourse,
  durationLabel,
  filtersFromParams,
  hasActiveFilters,
  MAX_SEARCH_LENGTH,
  paramsFromFilters,
  SORT_OPTIONS,
  type CatalogFilters,
} from '../../features/catalog/catalogFilters';
import { CourseCard, CourseCardSkeleton } from '../../features/catalog/CourseCard';
import { useAuth } from '../../auth/AuthContext';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { RazorpayDismissedError } from '../../lib/razorpay';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Tabs } from '../../components/ui/Tabs';
import { Spinner } from '../../components/ui/Spinner';
import { Modal } from '../../components/ui/Modal';
import { formatCoursePrice } from '../../lib/formatPrice';

const MODE_TABS: { value: CatalogFilters['deliveryMode']; label: string }[] = [
  { value: 'all', label: 'All courses' },
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'In person' },
];

const SEARCH_DEBOUNCE_MS = 300;

const SELECT_CLASS =
  'rounded-lg border border-slate-200 bg-white py-1.5 pl-2.5 pr-8 text-sm text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  // The URL is the source of truth for filters (shareable, survives reload).
  const filters = useMemo(() => filtersFromParams(searchParams), [searchParams]);

  // The search box updates the URL after a short pause, not on every key.
  const [searchInput, setSearchInput] = useState(filters.q);
  const [seenUrlQuery, setSeenUrlQuery] = useState(filters.q);
  if (filters.q !== seenUrlQuery) {
    // The URL changed from elsewhere (top-bar search, back button): follow it.
    setSeenUrlQuery(filters.q);
    setSearchInput(filters.q);
  }

  function updateFilters(next: Partial<CatalogFilters>) {
    setSearchParams(paramsFromFilters({ ...filters, ...next }), { replace: true });
  }

  useEffect(() => {
    if (searchInput.trim() === filters.q.trim()) return;
    const timer = window.setTimeout(() => {
      setSearchParams(paramsFromFilters({ ...filters, q: searchInput }), { replace: true });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters, setSearchParams]);

  const catalog = useCatalog(filters);
  const enrollments = useMyEnrollments();
  const accessByCourse = useMemo(
    () => accessStateByCourse(enrollments.data ?? []),
    [enrollments.data]
  );

  const [checkoutCourse, setCheckoutCourse] = useState<CourseDto | null>(null);

  const courses = useMemo(() => {
    // Keyset pages never overlap, but de-duplicate defensively.
    const seen = new Set<string>();
    return (catalog.data?.pages ?? [])
      .flatMap((page) => page.courses)
      .filter((course) => (seen.has(course.id) ? false : (seen.add(course.id), true)));
  }, [catalog.data]);
  const total = catalog.data?.pages[0]?.total ?? 0;
  const filtered = hasActiveFilters(filters);

  function clearFilters() {
    setSearchInput('');
    setSearchParams(paramsFromFilters({ ...filters, q: '', deliveryMode: 'all', price: 'all' }), {
      replace: true,
    });
  }

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-slate-900">Browse Courses</h1>
        <p className="text-sm text-slate-500">Find your next course and start learning today.</p>
      </div>

      <section aria-label="Search and filter courses" className="mb-5 flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <label htmlFor="catalog-search" className="sr-only">
              Search courses by title or description
            </label>
            <Search
              size={15}
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="catalog-search"
              type="search"
              value={searchInput}
              maxLength={MAX_SEARCH_LENGTH}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by title or description"
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-500">
              Price
              <select
                value={filters.price}
                onChange={(e) =>
                  updateFilters({ price: e.target.value as CatalogFilters['price'] })
                }
                className={SELECT_CLASS}
              >
                <option value="all">Any price</option>
                <option value="free">Free</option>
                <option value="paid">Paid</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-500">
              Sort
              <select
                value={filters.sort}
                onChange={(e) => updateFilters({ sort: e.target.value as CatalogFilters['sort'] })}
                className={SELECT_CLASS}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <Tabs
          tabs={MODE_TABS}
          value={filters.deliveryMode}
          onChange={(deliveryMode) => updateFilters({ deliveryMode })}
        />
      </section>

      {enrollments.error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle size={15} aria-hidden />
            Couldn&apos;t check which courses you&apos;re enrolled in, so enrollment badges may be
            missing.
          </span>
          <button
            type="button"
            onClick={() => void enrollments.refetch()}
            className="text-xs font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {catalog.isLoading ? (
        <div aria-busy="true" aria-label="Loading courses">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <CourseCardSkeleton key={i} />
            ))}
          </div>
        </div>
      ) : catalog.error ? (
        <Card>
          <div className="py-10 text-center" role="alert">
            <p className="text-sm text-red-600">
              {apiErrorMessage(catalog.error, "Couldn't load the catalog.")}
            </p>
            <Button
              variant="secondary"
              className="mt-4"
              onClick={() => void catalog.refetch()}
              disabled={catalog.isRefetching}
            >
              {catalog.isRefetching ? 'Retrying…' : 'Try again'}
            </Button>
          </div>
        </Card>
      ) : courses.length === 0 ? (
        <Card>
          <div className="py-10 text-center">
            {filtered ? (
              <>
                <p className="text-sm text-slate-600">No courses match your search or filters.</p>
                <Button variant="secondary" className="mt-4" onClick={clearFilters}>
                  <X size={14} aria-hidden /> Clear filters
                </Button>
              </>
            ) : (
              <p className="text-sm text-slate-400">No published courses yet — check back soon.</p>
            )}
          </div>
        </Card>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-500" aria-live="polite">
              {total} {total === 1 ? 'course' : 'courses'}
              {filtered ? ' match' : ' available'}
            </p>
            {filtered && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
              >
                <X size={12} aria-hidden /> Clear filters
              </button>
            )}
          </div>

          <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Courses">
            {courses.map((course) => (
              <li key={course.id} className="flex">
                <CourseCard
                  course={course}
                  access={accessByCourse.get(course.id) ?? 'none'}
                  onEnroll={setCheckoutCourse}
                />
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col items-center gap-2">
            <p className="text-xs text-slate-400">
              Showing {courses.length} of {total}
            </p>
            {catalog.hasNextPage && (
              <Button
                variant="secondary"
                onClick={() => void catalog.fetchNextPage()}
                disabled={catalog.isFetchingNextPage}
              >
                {catalog.isFetchingNextPage ? (
                  <>
                    <Spinner size="sm" label="Loading more courses" /> Loading…
                  </>
                ) : (
                  'Load more courses'
                )}
              </Button>
            )}
            {catalog.isFetchNextPageError && (
              <p className="text-xs text-red-600" role="alert">
                Couldn&apos;t load more courses. Please try again.
              </p>
            )}
          </div>
        </>
      )}

      <CheckoutDialog course={checkoutCourse} onClose={() => setCheckoutCourse(null)} />
    </div>
  );
}

/**
 * Confirm-and-pay dialog. The enrollment and payment flow itself is unchanged
 * (useEnroll: create enrollment → Razorpay for paid courses → server-side
 * signature verification); this only collects confirmation and shows results.
 */
function CheckoutDialog({ course, onClose }: { course: CourseDto | null; onClose: () => void }) {
  const { user } = useAuth();
  const enroll = useEnroll();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [shownFor, setShownFor] = useState<string | null>(null);

  // Reset when a different course's dialog opens.
  if ((course?.id ?? null) !== shownFor) {
    setShownFor(course?.id ?? null);
    setError(null);
    setSuccess(false);
  }

  async function confirm() {
    if (!course || enroll.isPending) return;
    setError(null);
    try {
      await enroll.mutateAsync({
        courseId: course.id,
        courseTitle: course.title,
        userEmail: user?.email,
      });
      setSuccess(true);
    } catch (err) {
      setError(
        err instanceof RazorpayDismissedError
          ? 'Payment window closed — you can try again whenever you’re ready.'
          : apiErrorMessage(err, 'Enrollment failed. Please try again.')
      );
    }
  }

  const isFree = course?.price === 0;

  return (
    <Modal open={Boolean(course)} onClose={onClose}>
      {course && !success && (
        <>
          <h2 className="mb-1 text-lg font-semibold text-slate-900">
            {isFree ? 'Confirm enrollment' : 'Confirm purchase'}
          </h2>
          <p className="mb-4 text-sm text-slate-500">
            {isFree
              ? 'This course is free — you’ll get access right away.'
              : 'Review your order before paying.'}
          </p>
          <div className="mb-4 rounded-xl border border-slate-200 p-4">
            <p className="font-medium text-slate-900">{course.title}</p>
            <p className="mb-3 text-xs text-slate-500">
              {course.deliveryMode === 'online' ? 'Online' : 'In person'} · {durationLabel(course)}
            </p>
            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
              <span className="text-slate-500">Total</span>
              <span className="font-semibold text-slate-900">
                {formatCoursePrice(course.price, course.currency)}
              </span>
            </div>
          </div>
          {error && (
            <p className="mb-3 text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button className="flex-1" onClick={() => void confirm()} disabled={enroll.isPending}>
              {enroll.isPending
                ? 'Processing…'
                : isFree
                  ? 'Enroll for free'
                  : 'Continue to payment'}
            </Button>
          </div>
          {!isFree && (
            <p className="mt-3 text-center text-xs text-slate-400">
              Test payment via Razorpay — card 4111 1111 1111 1111, any future expiry, any CVV. No
              real money moves.
            </p>
          )}
        </>
      )}
      {course && success && (
        <div className="text-center" role="status">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-green-600">
            <CheckCircle2 size={24} aria-hidden />
          </div>
          <h2 className="mb-1 text-lg font-semibold text-slate-900">You&apos;re enrolled!</h2>
          <p className="mb-4 text-sm text-slate-500">{course.title} is now in your courses.</p>
          <Link
            to={`/student/courses/${course.id}`}
            onClick={onClose}
            className="inline-flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Start learning
          </Link>
        </div>
      )}
    </Modal>
  );
}
