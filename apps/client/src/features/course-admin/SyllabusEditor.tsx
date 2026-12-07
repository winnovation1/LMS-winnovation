import { useRef, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, FileText, Lock, PlayCircle, Plus, Trash2, Users } from 'lucide-react';
import {
  parseYouTubeVideoId,
  youTubeThumbnailUrl,
  type CourseDeliveryMode,
} from '@forge-loom/shared-types';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { CONTROL_CLASS, controlTone, describedBy } from './formStyles';
import type { DayErrors, EditorDay } from './courseForm';

interface SyllabusEditorProps {
  days: EditorDay[];
  deliveryMode: CourseDeliveryMode;
  readOnly: boolean;
  /** Per-index validation errors to show. */
  errors: Record<number, DayErrors>;
  /** Saved days that can't be moved or removed (held/cancelled session). */
  lockedIds: Set<string>;
  /** Feedback for the last blocked action. */
  notice: string | null;
  onAdd: () => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
  onUpdate: (index: number, patch: Partial<EditorDay>) => void;
  /** Set by the parent right after adding a day, to focus its title. */
  focusKey: string | null;
  onFocused: () => void;
}

export function SyllabusEditor({
  days,
  deliveryMode,
  readOnly,
  errors,
  lockedIds,
  notice,
  onAdd,
  onMove,
  onRemove,
  onUpdate,
  focusKey,
  onFocused,
}: SyllabusEditorProps) {
  const isOnline = deliveryMode === 'online';
  const onFocusedRef = useRef(onFocused);
  onFocusedRef.current = onFocused;

  return (
    <div>
      {notice && (
        <p
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
        >
          <Lock size={14} aria-hidden className="mt-0.5 shrink-0" /> {notice}
        </p>
      )}

      {days.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center">
          <p className="text-sm font-medium text-slate-700">No lessons yet</p>
          <p className="mt-1 text-xs text-slate-500">
            A course needs at least one syllabus day before it can be published.
          </p>
          {!readOnly && (
            <Button variant="secondary" className="mt-4" onClick={onAdd}>
              <Plus size={14} aria-hidden /> Add the first lesson
            </Button>
          )}
        </div>
      ) : (
        <ol className="flex flex-col gap-3" aria-label="Syllabus lessons">
          {days.map((day, index) => {
            const locked = Boolean(day.id && lockedIds.has(day.id));
            const dayErrors = errors[index] ?? {};
            const label = day.title.trim() || 'Untitled lesson';
            const titleId = `day-${day.key}-title`;
            const descriptionId = `day-${day.key}-description`;
            const isReading = isOnline && day.lessonType === 'reading';
            // A saved video stays on an in-person course (it's kept for
            // online delivery); only show its field if it needs fixing.
            const showVideo = (isOnline && !isReading) || Boolean(dayErrors.video);

            return (
              <li
                key={day.key}
                className={`rounded-xl border p-4 ${
                  dayErrors.title || dayErrors.video ? 'border-red-200' : 'border-slate-200'
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white"
                      aria-hidden
                    >
                      {day.dayNumber}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Day {day.dayNumber} ·{' '}
                        {!isOnline ? 'Session' : isReading ? 'Reading lesson' : 'Video lesson'}
                      </span>
                      <span className="block truncate text-sm font-medium text-slate-800">
                        {label}
                      </span>
                    </span>
                    {locked && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600"
                        title="This day's session was held or cancelled, so it stays in place."
                      >
                        <Users size={11} aria-hidden /> Session held · fixed position
                      </span>
                    )}
                  </div>
                  {!readOnly && (
                    <div className="flex items-center gap-1">
                      <IconButton
                        label={`Move lesson ${day.dayNumber} (${label}) up`}
                        onClick={() => onMove(index, -1)}
                        disabled={index === 0}
                      >
                        <ArrowUp size={15} />
                      </IconButton>
                      <IconButton
                        label={`Move lesson ${day.dayNumber} (${label}) down`}
                        onClick={() => onMove(index, 1)}
                        disabled={index === days.length - 1}
                      >
                        <ArrowDown size={15} />
                      </IconButton>
                      <IconButton
                        label={`Remove lesson ${day.dayNumber} (${label})`}
                        onClick={() => onRemove(index)}
                        danger
                      >
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3">
                  <div>
                    <label
                      htmlFor={titleId}
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      Lesson title{' '}
                      <span className="text-red-500" aria-hidden>
                        *
                      </span>
                    </label>
                    <Input
                      id={titleId}
                      ref={(el) => {
                        if (el && focusKey === day.key) {
                          el.focus();
                          onFocusedRef.current();
                        }
                      }}
                      placeholder="e.g. Introduction to React"
                      value={day.title}
                      onChange={(e) => onUpdate(index, { title: e.target.value })}
                      aria-invalid={Boolean(dayErrors.title)}
                      aria-describedby={dayErrors.title ? describedBy(titleId) : undefined}
                      className={dayErrors.title ? controlTone(true) : ''}
                    />
                    {dayErrors.title && (
                      <p id={describedBy(titleId)} className="mt-1 text-xs text-red-600">
                        {dayErrors.title}
                      </p>
                    )}
                  </div>

                  {isOnline && (
                    <fieldset>
                      <legend className="mb-1 text-xs font-medium text-slate-600">
                        Lesson type
                      </legend>
                      <div
                        className="inline-flex rounded-lg border border-slate-200 p-0.5"
                        role="radiogroup"
                      >
                        <LessonTypeOption
                          name={`day-${day.key}-type`}
                          checked={!isReading}
                          onSelect={() => onUpdate(index, { lessonType: 'video' })}
                          icon={<PlayCircle size={14} aria-hidden />}
                          label="Video"
                        />
                        <LessonTypeOption
                          name={`day-${day.key}-type`}
                          checked={isReading}
                          onSelect={() =>
                            onUpdate(index, { lessonType: 'reading', youtubeVideoId: '' })
                          }
                          icon={<FileText size={14} aria-hidden />}
                          label="Reading (no video)"
                        />
                      </div>
                    </fieldset>
                  )}

                  {showVideo && (
                    <VideoField
                      id={`day-${day.key}-video`}
                      value={day.youtubeVideoId ?? ''}
                      error={dayErrors.video}
                      onChange={(value) => onUpdate(index, { youtubeVideoId: value })}
                    />
                  )}
                  {!isOnline && day.youtubeVideoId?.trim() && !dayErrors.video && (
                    <p className="text-xs text-slate-500">
                      Has a saved video — kept, and used again if the course is switched back to
                      online.
                    </p>
                  )}

                  <div>
                    <label
                      htmlFor={descriptionId}
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      {isReading ? 'Lesson content' : 'Description'}{' '}
                      <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <textarea
                      id={descriptionId}
                      rows={isReading ? 5 : 2}
                      placeholder={
                        isReading
                          ? 'What students should read or do — they mark this lesson as read when done.'
                          : 'What this lesson covers'
                      }
                      value={day.description ?? ''}
                      onChange={(e) => onUpdate(index, { description: e.target.value })}
                      className={`${CONTROL_CLASS} ${controlTone(false)} resize-y`}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {!readOnly && days.length > 0 && (
        <Button variant="secondary" className="mt-4 w-full sm:w-auto" onClick={onAdd}>
          <Plus size={14} aria-hidden /> Add lesson
        </Button>
      )}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`rounded-lg p-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-30 ${
        danger ? 'text-red-500 hover:bg-red-50' : 'text-slate-500 hover:bg-slate-100'
      }`}
    >
      {children}
    </button>
  );
}

function LessonTypeOption({
  name,
  checked,
  onSelect,
  icon,
  label,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium focus-within:ring-2 focus-within:ring-blue-500 ${
        checked ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      {icon}
      {label}
    </label>
  );
}

/**
 * Accepts a YouTube link or bare video ID. Shows a thumbnail when it parses,
 * an inline error when it doesn't, and collapses a pasted URL to just the ID
 * on blur so what's saved is obvious.
 */
function VideoField({
  id,
  value,
  error,
  onChange,
}: {
  id: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const trimmed = value.trim();
  const videoId = trimmed ? parseYouTubeVideoId(trimmed) : null;
  const invalid = Boolean(trimmed) && !videoId;
  const message = error ?? (invalid ? "That doesn't look like a YouTube link or video ID." : null);

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-600">
        YouTube video
      </label>
      <Input
        id={id}
        placeholder="Paste a YouTube link or video ID (unlisted, not private)"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (videoId && videoId !== value) onChange(videoId);
        }}
        aria-invalid={Boolean(message)}
        aria-describedby={describedBy(id)}
        className={message ? controlTone(true) : ''}
      />
      {message ? (
        <p id={describedBy(id)} className="mt-1 text-xs text-red-600">
          {message}
        </p>
      ) : !videoId ? (
        <p id={describedBy(id)} className="mt-1 text-xs text-slate-500">
          No video yet — until you add one, students see this as a reading lesson.
        </p>
      ) : (
        <span id={describedBy(id)} className="sr-only">
          Video {videoId} recognised
        </span>
      )}
      {videoId && (
        <a
          href={`https://www.youtube.com/watch?v=${videoId}`}
          target="_blank"
          rel="noreferrer"
          className="mt-2 flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 p-2 hover:bg-slate-100"
        >
          <img
            src={youTubeThumbnailUrl(videoId)}
            alt=""
            loading="lazy"
            className="aspect-video w-28 shrink-0 rounded bg-slate-200 object-cover"
          />
          <span className="text-xs text-slate-500">
            Video ID <span className="font-mono text-slate-700">{videoId}</span>
            <span className="block text-blue-600">Open on YouTube to check it plays ↗</span>
          </span>
        </a>
      )}
    </div>
  );
}
