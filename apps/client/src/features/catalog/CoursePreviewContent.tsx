import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import type { CourseDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { formatCoursePrice } from '../../lib/formatPrice';
import { durationLabel, lessonsLabel, trainerLabel } from './catalogFilters';

/**
 * The pre-enrollment course page, as a student sees it: description, key
 * facts and the syllabus outline. Never shows video ids — only whether each
 * lesson has a video. Shared by the student course page and the course
 * admin's "Student preview".
 */
export function CoursePreviewContent({
  course,
  back,
  action,
  notice,
}: {
  course: CourseDto;
  back: { to: string; label: string };
  /** The enroll call-to-action (students) or a disabled stand-in (admin preview). */
  action: ReactNode;
  /** Optional banner above everything, e.g. "Student preview". */
  notice?: ReactNode;
}) {
  const isOnline = course.deliveryMode === 'online';
  const isFree = course.price === 0;
  const offeredBy = course.publicInfo?.offeredBy;
  const facts: { label: string; value: string }[] = [
    { label: 'Format', value: isOnline ? 'Online, self-paced videos and reading' : 'In person' },
    { label: 'Duration', value: durationLabel(course) },
    { label: 'Syllabus', value: lessonsLabel(course) },
    { label: 'Trainer', value: trainerLabel(course) },
    { label: 'Price', value: formatCoursePrice(course.price, course.currency) },
    ...(offeredBy
      ? [
          {
            label: 'Offered by',
            value: offeredBy.department
              ? `${offeredBy.name} · ${offeredBy.department}`
              : offeredBy.name,
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-3xl">
      {notice}
      <Link
        to={back.to}
        className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600"
      >
        <ArrowLeft size={13} aria-hidden /> {back.label}
      </Link>
      <div className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{course.title}</h1>
          <Badge tone={isOnline ? 'blue' : 'purple'}>{isOnline ? 'Online' : 'In person'}</Badge>
          {isFree && <Badge tone="green">Free</Badge>}
        </div>
        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
          {course.description || 'No description yet.'}
        </p>
        <dl className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {fact.label}
              </dt>
              <dd className="text-sm text-slate-800">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {action}

      <Card>
        <h2 className="mb-3 font-semibold text-slate-900">What you&apos;ll cover</h2>
        <div className="flex flex-col divide-y divide-slate-100">
          {course.syllabus.length === 0 && (
            <p className="text-sm text-slate-400">The syllabus hasn&apos;t been published yet.</p>
          )}
          {course.syllabus.map((day) => (
            <div
              key={day.id ?? day.dayNumber}
              className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Day {day.dayNumber}: {day.title}
                </p>
                {day.description && <p className="text-xs text-slate-500">{day.description}</p>}
              </div>
              <span className="flex shrink-0 items-center gap-1 text-xs text-slate-400">
                <Lock size={13} aria-hidden />{' '}
                {!isOnline ? 'Session' : day.hasVideo ? 'Video lesson' : 'Reading'}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
