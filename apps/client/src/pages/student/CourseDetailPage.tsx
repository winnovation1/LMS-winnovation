import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarX2, CheckCircle2, CircleDashed, ClipboardList, XCircle } from 'lucide-react';
import type {
  AttendanceHistoryEntryDto,
  CourseDto,
  CourseViewerAccess,
} from '@forge-loom/shared-types';
import { useAuth } from '../../auth/AuthContext';
import {
  useCourseAssessments,
  useCourseAttendance,
  useCourseDetail,
  useCourseProgress,
  useEnroll,
} from '../../features/student/hooks';
import { CoursePlayer } from '../../features/course-player/CoursePlayer';
import { CourseClassroomPanel } from '../../features/batches/StudentClassroom';
import { Button } from '../../components/ui/Button';
import { ApiClientError } from '../../lib/apiClient';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { RazorpayDismissedError } from '../../lib/razorpay';
import { formatCoursePrice } from '../../lib/formatPrice';
import { CoursePreviewContent } from '../../features/catalog/CoursePreviewContent';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { ProgressDonut } from '../../components/ui/ProgressDonut';
import { PageLoading } from '../../components/ui/PageLoading';

const ATTENDANCE_BADGE: Record<
  'present' | 'absent' | 'excused',
  { tone: 'green' | 'red' | 'amber'; label: string }
> = {
  present: { tone: 'green', label: 'Present' },
  absent: { tone: 'red', label: 'Absent' },
  excused: { tone: 'amber', label: 'Excused' },
};

export function CourseDetailPage() {
  const { id: courseId } = useParams<{ id: string }>();
  const { data: course, isLoading, error, refetch, isRefetching } = useCourseDetail(courseId);

  if (isLoading) {
    return <PageLoading />;
  }

  if (!course) {
    const notFound = !error || (error instanceof ApiClientError && error.status === 404);
    return (
      <div className="mx-auto max-w-3xl py-12 text-center text-slate-500">
        <p className="text-lg font-semibold text-slate-800">
          {notFound ? 'Course not found' : "Couldn't load this course"}
        </p>
        {!notFound && (
          <p className="mt-1 text-sm">{apiErrorMessage(error, 'Something went wrong.')}</p>
        )}
        <div className="mt-4 flex justify-center gap-4">
          {!notFound && (
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isRefetching}
              className="text-sm font-medium text-[#2161F5] hover:underline"
            >
              {isRefetching ? 'Retrying…' : 'Try again'}
            </button>
          )}
          <Link
            to="/student/courses"
            className="text-sm font-medium text-[#2161F5] hover:underline"
          >
            ← Back to Courses
          </Link>
        </div>
      </div>
    );
  }

  // The server decides access (and only sends lesson videos with it); this
  // just picks the matching view.
  if (!hasLessonAccess(course.viewerAccess)) {
    return <CoursePreview course={course} />;
  }

  return (
    <>
      {course.deliveryMode === 'online' ? (
        <CoursePlayer course={course} />
      ) : (
        <OfflineCourseView course={course} />
      )}
      <div className={course.deliveryMode === 'online' ? 'mt-6' : 'mx-auto mt-6 max-w-3xl'}>
        <CourseClassroomPanel courseId={course.id} />
      </div>
    </>
  );
}

/** Offline courses: day-by-day attendance, sessions and assessments (unchanged behavior). */
function OfflineCourseView({ course }: { course: CourseDto }) {
  const { user } = useAuth();
  const { data: attendance, isLoading: attendanceLoading } = useCourseAttendance(
    user?.id,
    course.id
  );
  const { data: progress, isLoading: progressLoading } = useCourseProgress(user?.id, course.id);
  const { data: assessments } = useCourseAssessments(course.id);
  const [activeDay, setActiveDay] = useState<number | null>(null);

  const attendanceByDay = useMemo(() => {
    const map = new Map<number, AttendanceHistoryEntryDto>();
    attendance?.forEach((entry) => map.set(entry.session.dayNumber, entry));
    return map;
  }, [attendance]);

  const calendarEntries = useMemo(() => {
    const sessionEntries = (attendance ?? []).map((entry) => ({
      date: entry.session.scheduledDate,
      label: `Day ${entry.session.dayNumber}`,
      sub: entry.session.status === 'cancelled' ? 'Cancelled' : entry.session.status,
      tone: entry.session.status === 'cancelled' ? ('slate' as const) : ('blue' as const),
    }));
    const assessmentEntries = (assessments ?? []).map((assessment) => ({
      date: assessment.scheduledDate,
      label: assessment.title,
      sub: assessment.type,
      tone: 'amber' as const,
    }));
    return [...sessionEntries, ...assessmentEntries].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [attendance, assessments]);

  if (attendanceLoading || progressLoading) {
    return <PageLoading />;
  }

  const openDay = activeDay ?? course.syllabus[0]?.dayNumber ?? null;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <div className="mb-1 flex items-center gap-2">
          <h1 className="text-xl font-semibold text-slate-900">{course.title}</h1>
          <Badge tone="purple">Offline</Badge>
          {course.status === 'archived' && <Badge tone="slate">Archived</Badge>}
        </div>
        <p className="text-sm text-slate-500">{course.description || 'No description.'}</p>
      </div>

      {progress && (
        <Card className="mb-6">
          <div className="flex flex-wrap items-center gap-6">
            <ProgressDonut percent={progress.overallPercent} />
            <div className="grid flex-1 grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Modules Complete</p>
                <p className="font-medium text-slate-900">
                  {progress.modulesCompleted} / {progress.modulesTotal}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Next Session</p>
                <p className="font-medium text-slate-900">
                  {progress.nextSession
                    ? `Day ${progress.nextSession.dayNumber} · ${new Date(progress.nextSession.scheduledDate).toLocaleDateString()}`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Next Assessment</p>
                <p className="font-medium text-slate-900">
                  {progress.nextAssessment
                    ? `${progress.nextAssessment.title} · ${new Date(progress.nextAssessment.scheduledDate).toLocaleDateString()}`
                    : '—'}
                </p>
              </div>
            </div>
          </div>
        </Card>
      )}

      {calendarEntries.length > 0 && (
        <Card className="mb-6">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
            <ClipboardList size={16} /> Course Calendar
          </h2>
          <div className="flex flex-col divide-y divide-slate-100">
            {calendarEntries.map((entry, index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-slate-800">{entry.label}</p>
                  <Badge tone={entry.tone}>{entry.sub}</Badge>
                </div>
                <span className="text-xs text-slate-500">
                  {new Date(entry.date).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="flex flex-col gap-3">
        {course.syllabus.map((day) => {
          const isOpen = openDay === day.dayNumber;
          const attendanceEntry = attendanceByDay.get(day.dayNumber);

          return (
            <Card key={day.dayNumber} className="p-0">
              <button
                type="button"
                onClick={() => setActiveDay(isOpen ? null : day.dayNumber)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-3 p-4 text-left"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Day {day.dayNumber}: {day.title}
                  </p>
                  {day.description && <p className="text-xs text-slate-500">{day.description}</p>}
                </div>

                {attendanceEntry?.session.status === 'cancelled' ? (
                  <Badge tone="slate">
                    <span className="flex items-center gap-1">
                      <CalendarX2 size={12} /> Cancelled
                    </span>
                  </Badge>
                ) : attendanceEntry?.status ? (
                  <Badge tone={ATTENDANCE_BADGE[attendanceEntry.status].tone}>
                    {ATTENDANCE_BADGE[attendanceEntry.status].label}
                  </Badge>
                ) : (
                  <span className="flex items-center gap-1 text-xs text-slate-400">
                    <CircleDashed size={14} /> Not held yet
                  </span>
                )}
              </button>

              {isOpen && (
                <div className="border-t border-slate-100 p-4">
                  {attendanceEntry?.session.status === 'cancelled' ? (
                    <p className="flex items-center gap-2 text-sm text-slate-500">
                      <XCircle size={16} className="text-slate-400" /> This session was cancelled:{' '}
                      {attendanceEntry.session.cancelReason}
                    </p>
                  ) : attendanceEntry?.status ? (
                    <p className="flex items-center gap-2 text-sm text-slate-600">
                      <CheckCircle2 size={16} className="text-green-500" /> Marked{' '}
                      {ATTENDANCE_BADGE[attendanceEntry.status].label.toLowerCase()} on{' '}
                      {new Date(attendanceEntry.markedAt ?? '').toLocaleDateString()}
                    </p>
                  ) : (
                    <p className="text-sm text-slate-400">
                      Scheduled for{' '}
                      {attendanceEntry
                        ? new Date(attendanceEntry.session.scheduledDate).toLocaleDateString()
                        : 'a date to be announced'}{' '}
                      — attendance hasn&apos;t been taken yet.
                    </p>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function hasLessonAccess(access: CourseViewerAccess | undefined): boolean {
  return access === 'enrolled' || access === 'trainer' || access === 'owner';
}

/**
 * What a student without access sees: the course outline (no lesson videos —
 * the server doesn't send them) and a way to enroll or finish paying.
 */
function CoursePreview({ course }: { course: CourseDto }) {
  return (
    <CoursePreviewContent
      course={course}
      back={{ to: '/student/catalog', label: 'Back to catalog' }}
      action={<EnrollCallout course={course} />}
    />
  );
}

function EnrollCallout({ course }: { course: CourseDto }) {
  const { user } = useAuth();
  const enroll = useEnroll();
  const [error, setError] = useState<string | null>(null);
  const pending = course.viewerAccess === 'pending_payment';
  const isFree = course.price === 0;

  async function handleEnroll() {
    setError(null);
    try {
      // On success the course is refetched with the new access level and the
      // page switches to the full course view by itself.
      await enroll.mutateAsync({
        courseId: course.id,
        courseTitle: course.title,
        userEmail: user?.email,
      });
    } catch (err) {
      setError(
        err instanceof RazorpayDismissedError
          ? 'Payment window closed — you can try again whenever you’re ready.'
          : err instanceof ApiClientError
            ? err.message
            : 'Something went wrong. Please try again.'
      );
    }
  }

  return (
    <Card className={`mb-6 ${pending ? 'border-amber-200 bg-amber-50/60' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-semibold text-slate-900">
            {pending ? 'Your payment isn’t complete' : 'Enroll to unlock the lessons'}
          </p>
          <p className="text-sm text-slate-500">
            {pending
              ? 'Finish paying to get access to this course. You won’t be charged twice.'
              : isFree
                ? 'This course is free.'
                : `One-time payment of ${formatCoursePrice(course.price, course.currency)}.`}
          </p>
        </div>
        <Button onClick={() => void handleEnroll()} disabled={enroll.isPending}>
          {enroll.isPending
            ? 'Processing…'
            : pending
              ? 'Complete Payment'
              : isFree
                ? 'Enroll for Free'
                : 'Enroll Now'}
        </Button>
      </div>
      {error && (
        <p className="mt-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {enroll.isSuccess && !error && (
        <p className="mt-3 text-sm text-green-600">You&apos;re enrolled — loading your course…</p>
      )}
    </Card>
  );
}
