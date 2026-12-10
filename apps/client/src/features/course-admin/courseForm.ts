import {
  coursePriceProblem,
  parseYouTubeVideoId,
  type CourseDeliveryMode,
  type CourseDto,
  type CourseStatus,
  type SyllabusDayDto,
} from '@forge-loom/shared-types';

// Pure course-editor logic — no React, no I/O — unit-tested in
// courseForm.unit.test.ts. Every rule marked "server" below mirrors a check
// the API makes (course.validation.ts / course.service.ts); the server stays
// authoritative, this only reports problems earlier and per field.

/** Matches the server's limits (course.validation.ts). */
export const LIMITS = {
  titleMax: 200,
  durationHoursMax: 10_000,
  durationDaysMax: 3_650,
  priceMax: 99_999_999.99,
} as const;

/**
 * A syllabus day in the editor. Editor-only fields, never sent to the API:
 *  - key: a stable React key (the saved id, or a local one for new days), so
 *    inputs and thumbnails stay with their lesson when lessons move;
 *  - lessonType: online courses only — a reading lesson has no video.
 */
export interface EditorDay extends SyllabusDayDto {
  key: string;
  lessonType: 'video' | 'reading';
}

let nextNewDayKey = 0;

/** Keys saved days by their id; new days get a unique local key. */
export function toEditorDays(days: SyllabusDayDto[]): EditorDay[] {
  return days.map((day) => ({
    ...day,
    key: day.id ?? newDayKey(),
    lessonType: day.youtubeVideoId?.trim() ? 'video' : 'reading',
  }));
}

export function newEditorDay(dayNumber: number, deliveryMode: CourseDeliveryMode): EditorDay {
  return {
    key: newDayKey(),
    dayNumber,
    title: '',
    description: '',
    youtubeVideoId: '',
    lessonType: deliveryMode === 'online' ? 'video' : 'reading',
  };
}

export function newDayKey(): string {
  nextNewDayKey += 1;
  return `new-${nextNewDayKey}`;
}

export function renumber(days: EditorDay[]): EditorDay[] {
  return days.map((day, index) => ({ ...day, dayNumber: index + 1 }));
}

export interface CourseFormValues {
  title: string;
  description: string;
  deliveryMode: CourseDeliveryMode;
  durationHours: string;
  durationDays: string;
  price: string;
  currency: string;
  syllabus: SyllabusDayDto[];
}

export interface DayErrors {
  title?: string;
  video?: string;
}

export interface CourseFormErrors {
  title?: string;
  durationHours?: string;
  durationDays?: string;
  price?: string;
  /** Keyed by syllabus index. */
  days: Record<number, DayErrors>;
}

function wholeNumberProblem(raw: string, label: string, max: number): string | undefined {
  if (raw.trim() === '') return `${label} is required`;
  const value = Number(raw);
  if (!Number.isFinite(value)) return `${label} must be a number`;
  if (!Number.isInteger(value)) return `${label} must be a whole number`;
  if (value < 0) return `${label} can't be negative`;
  if (value > max) return `${label} can't be more than ${max.toLocaleString('en-US')}`;
  return undefined;
}

function priceProblem(raw: string, currency: string): string | undefined {
  if (raw.trim() === '') return 'Price is required (use 0 for a free course)';
  const value = Number(raw);
  if (!Number.isFinite(value)) return 'Price must be a number';
  if (value > LIMITS.priceMax) {
    return `Price can't be more than ${LIMITS.priceMax.toLocaleString('en-US')}`;
  }
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    return 'Price can have at most 2 decimal places';
  }
  // Shared with the server: minimum chargeable price and supported currency.
  return coursePriceProblem(value, currency || 'INR') ?? undefined;
}

export function hasInvalidVideo(day: Pick<SyllabusDayDto, 'youtubeVideoId'>): boolean {
  const value = day.youtubeVideoId?.trim();
  return Boolean(value) && parseYouTubeVideoId(value!) === null;
}

/** Everything the server would reject on save, per field. */
export function validateCourseForm(form: CourseFormValues): CourseFormErrors {
  const errors: CourseFormErrors = { days: {} };
  const title = form.title.trim();
  if (!title) errors.title = 'Course title is required';
  else if (title.length > LIMITS.titleMax) {
    errors.title = `Keep the title under ${LIMITS.titleMax} characters (now ${title.length})`;
  }

  errors.durationHours = wholeNumberProblem(
    form.durationHours,
    'Duration (hours)',
    LIMITS.durationHoursMax
  );
  errors.durationDays = wholeNumberProblem(
    form.durationDays,
    'Duration (days)',
    LIMITS.durationDaysMax
  );
  errors.price = priceProblem(form.price, form.currency);

  form.syllabus.forEach((day, index) => {
    const dayErrors: DayErrors = {};
    if (!day.title.trim()) dayErrors.title = 'Every lesson needs a title';
    // Checked in either mode: videos are kept (and sent) even while a course
    // is set to in-person, so switching modes never loses them.
    if (hasInvalidVideo(day)) {
      dayErrors.video = "That doesn't look like a YouTube link or video ID";
    }
    if (dayErrors.title || dayErrors.video) errors.days[index] = dayErrors;
  });

  return errors;
}

export function errorCount(errors: CourseFormErrors): number {
  const fieldErrors = [
    errors.title,
    errors.durationHours,
    errors.durationDays,
    errors.price,
  ].filter(Boolean).length;
  const dayErrors = Object.values(errors.days).reduce(
    (sum, day) => sum + (day.title ? 1 : 0) + (day.video ? 1 : 0),
    0
  );
  return fieldErrors + dayErrors;
}

export interface ChecklistItem {
  id: string;
  label: string;
  ok: boolean;
  /** Why it isn't ok, or extra context. */
  detail?: string;
}

export interface PublishReadiness {
  /** Things the server enforces when saving/publishing — all must pass. */
  required: ChecklistItem[];
  /** Helpful, but NOT enforced by the server; never blocks publishing. */
  recommended: ChecklistItem[];
  ready: boolean;
}

/**
 * The publish checklist. Required items are exactly the server's rules:
 *  - the course must be a draft (draft → published is the only way in);
 *  - everything saving checks (the editor saves unsaved edits first);
 *  - at least one syllabus day;
 *  - a chargeable price in a supported currency (or free).
 * Trainer, description and lesson videos are recommendations only.
 */
export function publishReadiness(
  form: CourseFormValues,
  status: CourseStatus | undefined,
  hasTrainer: boolean
): PublishReadiness {
  const errors = validateCourseForm(form);
  const dayIssues = Object.keys(errors.days).length;
  const isOnline = form.deliveryMode === 'online';

  const required: ChecklistItem[] = [
    {
      id: 'draft',
      label: 'Course is a draft',
      ok: status === 'draft',
      detail:
        status === undefined
          ? 'Save the course first.'
          : status !== 'draft'
            ? `It's already ${status}.`
            : undefined,
    },
    {
      id: 'title',
      label: 'Title',
      ok: !errors.title,
      detail: errors.title,
    },
    {
      id: 'duration',
      label: 'Duration in whole hours and days',
      ok: !errors.durationHours && !errors.durationDays,
      detail: errors.durationHours ?? errors.durationDays,
    },
    {
      id: 'price',
      label: 'Price and currency',
      ok: !errors.price,
      detail: errors.price,
    },
    {
      id: 'syllabus',
      label: 'At least one syllabus day',
      ok: form.syllabus.length > 0,
      detail: form.syllabus.length === 0 ? 'Add a lesson to the syllabus.' : undefined,
    },
    {
      id: 'lessons',
      label: isOnline
        ? 'Every lesson has a title and a valid video link (if any)'
        : 'Every lesson has a title',
      ok: dayIssues === 0,
      detail:
        dayIssues > 0
          ? `${dayIssues} ${dayIssues === 1 ? 'lesson needs' : 'lessons need'} fixing.`
          : undefined,
    },
  ];

  const recommended: ChecklistItem[] = [
    {
      id: 'trainer',
      label: 'Trainer assigned',
      ok: hasTrainer,
      detail: hasTrainer
        ? undefined
        : isOnline
          ? 'Optional. Students see "Trainer to be announced".'
          : 'Optional, but the trainer is who takes attendance for in-person sessions.',
    },
    {
      id: 'description',
      label: 'Description',
      ok: form.description.trim().length > 0,
      detail: form.description.trim() ? undefined : 'Optional. Shown in the catalog and preview.',
    },
  ];

  if (isOnline && form.syllabus.length > 0) {
    const withVideo = form.syllabus.filter(
      (day) => day.youtubeVideoId?.trim() && !hasInvalidVideo(day)
    ).length;
    const reading = form.syllabus.length - withVideo;
    recommended.push({
      id: 'videos',
      label: 'Lesson videos',
      ok: reading === 0,
      detail:
        reading === 0
          ? `All ${withVideo} lessons have a video.`
          : `${withVideo} with video, ${reading} reading ${reading === 1 ? 'lesson' : 'lessons'} — students mark reading lessons as read. Optional.`,
    });
  }

  return { required, recommended, ready: required.every((item) => item.ok) };
}

/**
 * Days whose session has been held or cancelled. The server refuses to move
 * or remove them (their attendance history is tied to the day number).
 */
export function lockedDayIds(
  syllabus: SyllabusDayDto[],
  sessions: { dayNumber: number; status: string }[]
): Set<string> {
  const lockedNumbers = new Set(
    sessions.filter((s) => s.status !== 'scheduled').map((s) => s.dayNumber)
  );
  return new Set(
    syllabus.filter((d) => d.id && lockedNumbers.has(d.dayNumber)).map((d) => d.id as string)
  );
}

/**
 * Why a syllabus edit would be refused on save, or null if it's fine:
 * every locked day must keep its day number. (Removing or moving an earlier
 * day renumbers the later ones too.) Checked against the SAVED positions.
 */
export function syllabusEditProblem(
  saved: SyllabusDayDto[],
  next: SyllabusDayDto[],
  locked: Set<string>
): string | null {
  for (const id of locked) {
    const before = saved.find((d) => d.id === id);
    if (!before) continue;
    const after = next.find((d) => d.id === id);
    if (!after) {
      return `Day ${before.dayNumber} ("${before.title}") already has a held or cancelled session, so it can't be removed.`;
    }
    if (after.dayNumber !== before.dayNumber) {
      return `Day ${before.dayNumber} ("${before.title}") already has a held or cancelled session, so it has to stay Day ${before.dayNumber}. Add new lessons after it instead.`;
    }
  }
  return null;
}

/**
 * The syllabus as the API expects it: no editor-only fields, bare video ids.
 * A reading lesson on an online course is sent without a video. Otherwise
 * videos are sent whatever the delivery mode (as before), so toggling a
 * course between online and in-person never deletes them.
 */
export function toSyllabusInput(
  days: EditorDay[],
  deliveryMode: CourseDeliveryMode
): SyllabusDayDto[] {
  return days.map(({ key: _key, hasVideo: _hasVideo, lessonType, ...day }) => ({
    ...day,
    youtubeVideoId:
      deliveryMode === 'online' && lessonType === 'reading'
        ? undefined
        : day.youtubeVideoId?.trim()
          ? (parseYouTubeVideoId(day.youtubeVideoId) ?? undefined)
          : undefined,
  }));
}

/**
 * The course as a not-yet-enrolled student receives it, for the admin's
 * student preview: no video ids, no access.
 */
export function asStudentSees(course: CourseDto): CourseDto {
  return {
    ...course,
    viewerAccess: 'none',
    syllabus: course.syllabus.map(({ youtubeVideoId, ...day }) => ({
      ...day,
      hasVideo: day.hasVideo ?? Boolean(youtubeVideoId),
    })),
  };
}
