import { useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  FileText,
  PartyPopper,
} from 'lucide-react';
import type { CourseDto } from '@forge-loom/shared-types';
import { useAuth } from '../../auth/AuthContext';
import { useCourseProgress, useVideoProgress } from '../student/hooks';
import { useLessonProgressReporter, useMarkLessonRead } from './hooks';
import {
  buildLessons,
  neighbours,
  parseLessonParam,
  pickCurrentLesson,
  resumePosition,
  summarizeLessons,
  type Lesson,
} from './lessons';
import { LessonList } from './LessonList';
import { YouTubePlayer } from '../../components/video/YouTubePlayer';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { ProgressDonut } from '../../components/ui/ProgressDonut';
import { Spinner } from '../../components/ui/Spinner';
import { apiErrorMessage } from '../../lib/apiErrorMessage';

/**
 * The learning view for an online course. Only rendered for viewers the
 * server granted lesson access (enrolled, trainer, owner) — it's the server
 * that decides, by only sending video ids to them.
 */
export function CoursePlayer({ course }: { course: CourseDto }) {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const playerAnchorRef = useRef<HTMLDivElement>(null);

  const {
    data: videoProgress,
    isLoading: videoProgressLoading,
    error: videoProgressError,
    refetch: refetchVideoProgress,
  } = useVideoProgress(course.id);
  const { data: courseProgress } = useCourseProgress(user?.id, course.id);
  const { report, saveError } = useLessonProgressReporter(course.id);

  const lessons = useMemo(
    () => buildLessons(course.syllabus, videoProgress),
    [course.syllabus, videoProgress]
  );
  const requestedDay = parseLessonParam(searchParams.get('lesson'));
  const current = pickCurrentLesson(lessons, requestedDay);
  const { previous, next, index } = current
    ? neighbours(lessons, current.dayNumber)
    : { previous: undefined, next: undefined, index: -1 };
  const summary = summarizeLessons(lessons);

  function goTo(dayNumber: number) {
    // In the URL so reload, back/forward and shared links land on the lesson.
    setSearchParams(
      (params) => {
        const nextParams = new URLSearchParams(params);
        nextParams.set('lesson', String(dayNumber));
        return nextParams;
      },
      { preventScrollReset: true }
    );
    // Lesson list sits below the player on small screens: bring the player
    // back into view. A no-op when it's already visible.
    playerAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // Server rollup is the source of truth for the course percentage; it's
  // refetched whenever a lesson newly completes.
  const percent = courseProgress?.overallPercent ?? 0;
  const courseComplete = courseProgress
    ? courseProgress.modulesTotal > 0 &&
      courseProgress.modulesCompleted >= courseProgress.modulesTotal
    : false;

  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <header className="mb-5">
        <Link
          to="/student/courses"
          className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600"
        >
          <ArrowLeft size={13} /> My Courses
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{course.title}</h1>
          <Badge tone="blue">Online</Badge>
          {course.status === 'archived' && <Badge tone="slate">Archived</Badge>}
        </div>
        <div className="mt-3 flex max-w-md items-center gap-3">
          <ProgressBar percent={percent} />
          <span className="shrink-0 text-xs font-semibold text-slate-600">{percent}% complete</span>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="flex min-w-0 flex-col gap-4" aria-label="Current lesson">
          <div ref={playerAnchorRef} className="scroll-mt-4">
            <LessonStage
              lesson={current}
              loading={videoProgressLoading}
              onProgress={(positionSeconds, durationSeconds) => {
                if (!current) return;
                report({ dayNumber: current.dayNumber, positionSeconds, durationSeconds });
              }}
            />
          </div>

          {videoProgressError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
            >
              <span>
                {apiErrorMessage(videoProgressError, "Couldn't load your saved progress.")} Videos
                will start from the beginning.
              </span>
              <button
                type="button"
                onClick={() => void refetchVideoProgress()}
                className="text-xs font-semibold underline"
              >
                Retry
              </button>
            </div>
          )}

          {current ? (
            <Card className="p-5 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
                Lesson {index + 1} of {lessons.length} · Day {current.dayNumber}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">{current.title}</h2>
              {current.description && (
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {current.description}
                </p>
              )}

              <LessonStatusLine lesson={current} courseId={course.id} />
              {saveError && (
                <p className="mt-2 text-xs text-red-600" role="alert">
                  {saveError}
                </p>
              )}

              <nav
                className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4"
                aria-label="Lesson navigation"
              >
                <Button
                  variant="secondary"
                  onClick={() => previous && goTo(previous.dayNumber)}
                  disabled={!previous}
                  aria-label={
                    previous ? `Previous lesson: ${previous.title}` : 'No previous lesson'
                  }
                >
                  <ChevronLeft size={16} /> Previous
                </Button>
                <Button
                  // Emphasised once this lesson is done, to suggest moving on.
                  variant={current.state === 'completed' ? 'primary' : 'secondary'}
                  onClick={() => next && goTo(next.dayNumber)}
                  disabled={!next}
                  aria-label={next ? `Next lesson: ${next.title}` : 'No next lesson'}
                >
                  Next <ChevronRight size={16} />
                </Button>
              </nav>
            </Card>
          ) : (
            <Card>
              <p className="py-6 text-center text-sm text-slate-400">
                This course has no lessons yet.
              </p>
            </Card>
          )}

          {courseComplete && <CompletionBanner />}
        </section>

        <aside
          className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start"
          aria-label="Course progress and lessons"
        >
          <Card className="p-5">
            <div className="flex items-center gap-4">
              <ProgressDonut percent={percent} size={76} strokeWidth={8} />
              <dl className="grid flex-1 grid-cols-2 gap-x-3 gap-y-2 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Completed</dt>
                  <dd className="font-semibold text-slate-900">{summary.completed}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Remaining</dt>
                  <dd className="font-semibold text-slate-900">{summary.remaining}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">Next assessment</dt>
                  <dd className="truncate font-medium text-slate-800">
                    {courseProgress?.nextAssessment
                      ? `${courseProgress.nextAssessment.title} · ${new Date(courseProgress.nextAssessment.scheduledDate).toLocaleDateString()}`
                      : '—'}
                  </dd>
                </div>
              </dl>
            </div>
            {summary.readingLessons > 0 && (
              <p className="mt-3 text-xs text-slate-400">
                Includes {summary.readingLessons} reading{' '}
                {summary.readingLessons === 1 ? 'lesson' : 'lessons'} — mark each one read when
                you&apos;ve gone through it.
              </p>
            )}
          </Card>

          <Card className="p-3">
            <h2 className="px-2 pb-2 pt-1 text-sm font-semibold text-slate-900">
              Lessons <span className="font-normal text-slate-400">({lessons.length})</span>
            </h2>
            <div className="max-h-[60vh] overflow-y-auto pr-1">
              <LessonList lessons={lessons} currentDay={current?.dayNumber} onSelect={goTo} />
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function LessonStage({
  lesson,
  loading,
  onProgress,
}: {
  lesson: Lesson | undefined;
  loading: boolean;
  onProgress: (positionSeconds: number, durationSeconds: number) => void;
}) {
  // Wait for saved progress before creating the player: the start position
  // is read once, at creation.
  if (loading) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-slate-900">
        <Spinner size="lg" label="Loading lesson" className="border-white border-t-transparent" />
      </div>
    );
  }

  if (!lesson?.videoId) {
    const message = !lesson
      ? { title: 'Nothing to play yet.', body: null }
      : lesson.kind === 'reading'
        ? {
            title: 'Reading lesson',
            body: 'This lesson has no video. Go through the notes below, then mark it as read.',
          }
        : { title: "This lesson's video isn't available to you.", body: null };
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-6 text-center">
        <FileText size={30} className="text-slate-300" aria-hidden />
        <p className="text-sm font-medium text-slate-700">{message.title}</p>
        {message.body && <p className="max-w-sm text-xs text-slate-500">{message.body}</p>}
      </div>
    );
  }

  return (
    <YouTubePlayer
      // Keyed by lesson as well as video: two days sharing one video must
      // still get separate players (and separate progress).
      key={`${lesson.dayNumber}:${lesson.videoId}`}
      videoId={lesson.videoId}
      initialPositionSeconds={resumePosition(lesson.progress)}
      onProgress={onProgress}
    />
  );
}

function LessonStatusLine({ lesson, courseId }: { lesson: Lesson; courseId: string }) {
  if (lesson.state === 'no_video') return null;
  if (lesson.state === 'completed') {
    return (
      <p className="mt-4 flex items-center gap-1.5 text-sm font-medium text-green-700">
        <CheckCircle2 size={16} />{' '}
        {lesson.kind === 'reading' ? 'Marked as read' : 'Lesson completed'}
      </p>
    );
  }
  if (lesson.state === 'unread') {
    // Keyed so a pending/error state never carries over to another lesson.
    return <MarkAsRead key={lesson.dayNumber} courseId={courseId} dayNumber={lesson.dayNumber} />;
  }
  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
        <span>Watch the video through to complete this lesson — skipped parts don’t count.</span>
        <span className="font-semibold text-slate-700">{lesson.percentWatched}%</span>
      </div>
      <ProgressBar percent={lesson.percentWatched} />
    </div>
  );
}

function MarkAsRead({ courseId, dayNumber }: { courseId: string; dayNumber: number }) {
  const markRead = useMarkLessonRead(courseId);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
      <p className="min-w-0 flex-1 text-xs text-slate-600">
        Finished going through this lesson? Marking it read counts it towards your course progress.
      </p>
      <Button
        onClick={() => {
          // Guard against double clicks; the server is idempotent anyway.
          if (!markRead.isPending) markRead.mutate(dayNumber);
        }}
        disabled={markRead.isPending}
      >
        <CheckCircle2 size={16} /> {markRead.isPending ? 'Saving…' : 'Mark as read'}
      </Button>
      {markRead.error && (
        <p className="w-full text-xs text-red-600" role="alert">
          {apiErrorMessage(markRead.error, "Couldn't save. Please try again.")}
        </p>
      )}
    </div>
  );
}

function CompletionBanner() {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-green-200 bg-green-50 p-5">
      <PartyPopper size={28} className="shrink-0 text-green-600" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-green-900">You&apos;ve completed every lesson!</p>
        <p className="text-sm text-green-800">
          You&apos;re now eligible for a certificate. Your trainer or course admin issues it; once
          issued it appears in Certifications, ready to download.
        </p>
      </div>
      <Link
        to="/student/certifications"
        className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
      >
        View certificates
      </Link>
    </div>
  );
}
