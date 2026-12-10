import { Link } from 'react-router-dom';
import {
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  Laptop,
  MapPin,
  ShoppingCart,
  UserRound,
} from 'lucide-react';
import type { CourseDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { formatCoursePrice } from '../../lib/formatPrice';
import {
  durationLabel,
  hasCourseAccess,
  lessonsLabel,
  primaryActionLabel,
  trainerLabel,
  type CatalogAccessState,
} from './catalogFilters';

const CARD_ACCENTS = [
  'from-blue-500 to-blue-700',
  'from-emerald-500 to-emerald-700',
  'from-violet-500 to-violet-700',
  'from-orange-400 to-orange-600',
  'from-teal-500 to-teal-700',
  'from-pink-500 to-pink-700',
];

/** Stable per course (not per position), so a card keeps its colour across filters. */
function accentFor(courseId: string): string {
  let hash = 0;
  for (const char of courseId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return CARD_ACCENTS[hash % CARD_ACCENTS.length]!;
}

const ACCESS_BADGE: Partial<
  Record<CatalogAccessState, { tone: 'green' | 'blue' | 'amber'; label: string }>
> = {
  enrolled: { tone: 'blue', label: 'Enrolled' },
  completed: { tone: 'green', label: 'Completed' },
  pending_payment: { tone: 'amber', label: 'Payment pending' },
};

interface CourseCardProps {
  course: CourseDto;
  access: CatalogAccessState;
  /** Enroll, or finish a pending payment — opens the checkout dialog. */
  onEnroll: (course: CourseDto) => void;
}

export function CourseCard({ course, access, onEnroll }: CourseCardProps) {
  const isFree = course.price === 0;
  const isOnline = course.deliveryMode === 'online';
  const courseUrl = `/student/courses/${course.id}`;
  const titleId = `course-card-${course.id}`;
  const accessBadge = ACCESS_BADGE[access];
  const offeredBy = course.publicInfo?.offeredBy;

  return (
    <article
      aria-labelledby={titleId}
      className="flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-blue-500 hover:shadow-md"
    >
      <div
        className={`flex h-20 items-start justify-between gap-2 bg-gradient-to-br p-4 ${accentFor(course.id)}`}
      >
        <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
          {isOnline ? <Laptop size={12} aria-hidden /> : <MapPin size={12} aria-hidden />}
          {isOnline ? 'Online' : 'In person'}
        </span>
        {isFree && (
          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-green-700">
            Free
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        {accessBadge && (
          <div className="mb-2">
            <Badge tone={accessBadge.tone}>{accessBadge.label}</Badge>
          </div>
        )}
        <h3 id={titleId} className="font-semibold leading-snug text-slate-900">
          <Link
            to={courseUrl}
            className="rounded hover:text-blue-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {course.title}
          </Link>
        </h3>
        {offeredBy && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
            <Building2 size={12} aria-hidden />
            {offeredBy.name}
            {offeredBy.department ? ` · ${offeredBy.department}` : ''}
          </p>
        )}
        <p className="mt-2 line-clamp-3 text-sm text-slate-600">
          {course.description || 'No description provided yet.'}
        </p>

        <dl className="mt-4 flex flex-col gap-1.5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <dt className="sr-only">Duration</dt>
            <Clock size={13} aria-hidden className="shrink-0 text-slate-400" />
            <dd>{durationLabel(course)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="sr-only">Syllabus</dt>
            <BookOpen size={13} aria-hidden className="shrink-0 text-slate-400" />
            <dd>{lessonsLabel(course)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="sr-only">Trainer</dt>
            <UserRound size={13} aria-hidden className="shrink-0 text-slate-400" />
            <dd className="truncate">{trainerLabel(course)}</dd>
          </div>
        </dl>

        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-slate-400">Price</p>
            <p className={`text-lg font-bold ${isFree ? 'text-green-600' : 'text-slate-900'}`}>
              {formatCoursePrice(course.price, course.currency)}
            </p>
          </div>
          {!hasCourseAccess(access) && (
            <Link
              to={courseUrl}
              className="text-xs font-medium text-blue-600 hover:underline"
              aria-label={`View details for ${course.title}`}
            >
              View details
            </Link>
          )}
        </div>

        <div className="mt-3">
          {hasCourseAccess(access) ? (
            <Link
              to={courseUrl}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <CheckCircle2 size={15} aria-hidden /> {primaryActionLabel(access, isFree)}
            </Link>
          ) : (
            <Button
              className="w-full"
              onClick={() => onEnroll(course)}
              aria-label={`${primaryActionLabel(access, isFree)}: ${course.title}`}
            >
              <ShoppingCart size={15} aria-hidden /> {primaryActionLabel(access, isFree)}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

export function CourseCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-hidden>
      <div className="h-20 animate-pulse bg-slate-200/75" />
      <div className="space-y-3 p-5">
        <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200/75" />
        <div className="h-3 w-full animate-pulse rounded bg-slate-200/75" />
        <div className="h-3 w-5/6 animate-pulse rounded bg-slate-200/75" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-slate-200/75" />
        <div className="h-9 w-full animate-pulse rounded-lg bg-slate-200/75" />
      </div>
    </div>
  );
}
