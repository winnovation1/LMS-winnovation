import { CheckCircle2, FileText, PlayCircle } from 'lucide-react';
import type { Lesson } from './lessons';

const STATE_LABEL: Record<Lesson['state'], string> = {
  completed: 'Completed',
  in_progress: 'In progress',
  not_started: 'Not started',
  unread: 'Reading · not marked read',
  no_video: 'Video unavailable',
};

function stateLabel(lesson: Lesson): string {
  if (lesson.state === 'in_progress') return `${lesson.percentWatched}% watched`;
  if (lesson.state === 'completed' && lesson.kind === 'reading') return 'Completed · read';
  return STATE_LABEL[lesson.state];
}

interface LessonListProps {
  lessons: Lesson[];
  currentDay: number | undefined;
  onSelect: (dayNumber: number) => void;
}

export function LessonList({ lessons, currentDay, onSelect }: LessonListProps) {
  return (
    <ol className="flex flex-col gap-1" aria-label="Course lessons">
      {lessons.map((lesson) => {
        const isCurrent = lesson.dayNumber === currentDay;
        return (
          <li key={lesson.dayNumber}>
            <button
              type="button"
              onClick={() => onSelect(lesson.dayNumber)}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                isCurrent ? 'bg-blue-50 ring-1 ring-blue-200' : 'hover:bg-slate-50'
              }`}
            >
              <LessonStateIcon lesson={lesson} />
              <span className="min-w-0 flex-1">
                <span
                  className={`block text-[11px] font-semibold uppercase tracking-wide ${
                    isCurrent ? 'text-blue-600' : 'text-slate-400'
                  }`}
                >
                  Day {lesson.dayNumber}
                </span>
                <span
                  className={`block truncate text-sm ${
                    isCurrent ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'
                  }`}
                >
                  {lesson.title}
                </span>
                <span
                  className={`block text-xs ${
                    lesson.state === 'completed' ? 'text-green-700' : 'text-slate-400'
                  }`}
                >
                  {stateLabel(lesson)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function LessonStateIcon({ lesson }: { lesson: Lesson }) {
  // Icons carry the state visually; the text line above carries it for
  // screen readers, so these are decorative.
  if (lesson.state === 'completed') {
    return <CheckCircle2 size={18} aria-hidden className="mt-0.5 shrink-0 text-green-600" />;
  }
  if (lesson.state === 'unread' || lesson.state === 'no_video') {
    return <FileText size={18} aria-hidden className="mt-0.5 shrink-0 text-slate-300" />;
  }
  if (lesson.state === 'in_progress') {
    return <ProgressRing percent={lesson.percentWatched} />;
  }
  return <PlayCircle size={18} aria-hidden className="mt-0.5 shrink-0 text-slate-300" />;
}

function ProgressRing({ percent }: { percent: number }) {
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      aria-hidden
      className="mt-0.5 shrink-0 -rotate-90"
    >
      <circle cx="9" cy="9" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="2.5" />
      <circle
        cx="9"
        cy="9"
        r={radius}
        fill="none"
        stroke="#2563eb"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - Math.min(100, percent) / 100)}
      />
    </svg>
  );
}
