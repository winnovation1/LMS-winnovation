import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Eye,
  GraduationCap,
  ListOrdered,
  MonitorPlay,
  Pencil,
  UserRound,
  Users,
} from 'lucide-react';
import type { CourseAdminCourseDto } from '@forge-loom/shared-types';
import { formatCoursePrice } from '../../../lib/formatPrice';
import { completionLabel, completionPercent, formatMoney, STATUS_STYLE } from './dashboardStats';
import { StatusBadge } from './DashboardWidgets';

/**
 * One course in the management list. No nested links: the title is the main
 * link (to the editor) and the actions are separate, labelled links.
 */
export function CourseRow({ course }: { course: CourseAdminCourseDto }) {
  const { stats } = course;
  const isOnline = course.deliveryMode === 'online';
  const editLabel = course.status === 'archived' ? 'View' : 'Edit';
  const completion = completionPercent(course);

  return (
    <li className="group relative overflow-hidden rounded-2xl border border-slate-200/70 bg-white/80 py-4 pl-5 pr-4 transition duration-200 focus-within:border-blue-200 hover:-translate-y-px hover:border-blue-200 hover:bg-white hover:shadow-[0_14px_30px_-14px_rgba(33,97,245,0.25)] sm:pr-5">
      {/* Status colour stripe (the badge carries the same information as text). */}
      <span
        aria-hidden
        className={`absolute inset-y-0 left-0 w-1 ${STATUS_STYLE[course.status].bar}`}
      />
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:gap-6">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <span
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ring-1 ring-inset transition-transform duration-200 group-hover:scale-105 ${
              isOnline
                ? 'from-blue-100 to-blue-50 text-[#2161F5] ring-blue-100'
                : 'from-indigo-100 to-indigo-50 text-indigo-600 ring-indigo-100'
            }`}
            aria-hidden
          >
            {isOnline ? <MonitorPlay size={21} /> : <Users size={21} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                to={`/course-admin/courses/${course.id}/edit`}
                className="min-w-0 truncate rounded text-[15px] font-bold text-[#15213D] hover:text-[#2161F5] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2161F5]"
              >
                {course.title}
              </Link>
              <StatusBadge status={course.status} />
            </div>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-[#617594]">
              <Meta icon={isOnline ? <MonitorPlay size={12} /> : <Users size={12} />}>
                {isOnline ? 'Online' : 'In person'}
              </Meta>
              <Meta icon={<CalendarDays size={12} />}>
                {course.durationDays} {course.durationDays === 1 ? 'day' : 'days'}
              </Meta>
              <Meta icon={<ListOrdered size={12} />}>
                {course.syllabus.length} {course.syllabus.length === 1 ? 'lesson' : 'lessons'}
              </Meta>
              <Meta>
                <span className="rounded-md bg-slate-100 px-1.5 py-px font-semibold text-[#15213D]">
                  {formatCoursePrice(course.price, course.currency)}
                </span>
              </Meta>
              <Meta icon={<UserRound size={12} />}>
                <span className="truncate">{course.trainerEmail ?? 'No trainer assigned'}</span>
              </Meta>
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-slate-100 pt-3 lg:flex-nowrap lg:border-0 lg:pt-0">
          {/* Fixed widths so stats and buttons line up from card to card. */}
          <dl className="grid grid-cols-3 gap-3 text-center sm:w-[248px]">
            <Stat label="Enrolled" value={String(stats.enrolledCount)} />
            <div className="flex min-w-[56px] flex-col-reverse items-center">
              <dt className="text-[11px] text-[#617594]">Completed</dt>
              <dd className="text-sm font-bold text-[#15213D]">
                {completionLabel(course)}
                {completion !== null && (
                  <span
                    className="mx-auto mt-1 block h-1 w-12 overflow-hidden rounded-full bg-slate-100"
                    aria-hidden
                  >
                    <span
                      className="block h-full rounded-full bg-emerald-500"
                      style={{ width: `${completion}%` }}
                    />
                  </span>
                )}
              </dd>
            </div>
            <Stat label="Revenue" value={formatMoney(stats.revenue, course.currency)} />
          </dl>
          <div className="flex items-center gap-1.5">
            <RowAction
              to={`/course-admin/courses/${course.id}/edit`}
              label={editLabel}
              description={`${editLabel} ${course.title}`}
              icon={<Pencil size={14} />}
              primary
            />
            <RowAction
              to={`/course-admin/courses/${course.id}/students`}
              label="Students"
              description={`Students and certificates for ${course.title}`}
              icon={<GraduationCap size={14} />}
            />
            <RowAction
              to={`/course-admin/courses/${course.id}/preview`}
              label="Preview"
              description={`Student preview of ${course.title}`}
              icon={<Eye size={14} />}
            />
          </div>
        </div>
      </div>
    </li>
  );
}

function Meta({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-w-0 max-w-full items-center gap-1">
      {icon && (
        <span aria-hidden className="shrink-0 text-slate-400">
          {icon}
        </span>
      )}
      {children}
    </li>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    // Label first in the markup (dt before dd), value shown on top.
    <div className="flex min-w-[56px] flex-col-reverse">
      <dt className="text-[11px] text-[#617594]">{label}</dt>
      <dd className="truncate text-sm font-bold text-[#15213D]" title={value}>
        {value}
      </dd>
    </div>
  );
}

/** Text label from sm up; icon-only (with an accessible name) on phones. */
function RowAction({
  to,
  label,
  description,
  icon,
  primary,
}: {
  to: string;
  label: string;
  description: string;
  icon: ReactNode;
  primary?: boolean;
}) {
  return (
    <Link
      to={to}
      aria-label={description}
      title={description}
      className={`inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2161F5] focus-visible:ring-offset-1 sm:px-3 ${
        primary
          ? 'bg-[#2161F5] text-white shadow-[0_6px_14px_-6px_rgba(33,97,245,0.6)] hover:bg-blue-700'
          : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50/50 hover:text-[#2161F5]'
      }`}
    >
      <span aria-hidden>{icon}</span>
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}
