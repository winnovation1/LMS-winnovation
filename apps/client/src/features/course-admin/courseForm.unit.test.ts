import { describe, expect, it } from 'vitest';
import type { CourseDto, SyllabusDayDto } from '@forge-loom/shared-types';
import {
  asStudentSees,
  errorCount,
  lockedDayIds,
  newEditorDay,
  publishReadiness,
  renumber,
  syllabusEditProblem,
  toEditorDays,
  toSyllabusInput,
  validateCourseForm,
  type CourseFormValues,
} from './courseForm';

const VIDEO_ID = 'dQw4w9WgXcQ';

function form(overrides: Partial<CourseFormValues> = {}): CourseFormValues {
  return {
    title: 'React basics',
    description: 'Learn React',
    deliveryMode: 'online',
    durationHours: '10',
    durationDays: '5',
    price: '0',
    currency: 'INR',
    syllabus: [{ id: 'd1', dayNumber: 1, title: 'Intro', youtubeVideoId: VIDEO_ID }],
    ...overrides,
  };
}

describe('validateCourseForm', () => {
  it('accepts a valid course', () => {
    expect(errorCount(validateCourseForm(form()))).toBe(0);
  });

  it('reports field-specific errors', () => {
    const errors = validateCourseForm(
      form({ title: '   ', durationHours: '1.5', durationDays: '-1', price: '' })
    );
    expect(errors.title).toMatch(/required/);
    expect(errors.durationHours).toMatch(/whole number/);
    expect(errors.durationDays).toMatch(/negative/);
    expect(errors.price).toMatch(/required/);
    expect(errorCount(errors)).toBe(4);
  });

  it('limits the title to 200 characters after trimming', () => {
    expect(validateCourseForm(form({ title: ` ${'a'.repeat(200)} ` })).title).toBeUndefined();
    expect(validateCourseForm(form({ title: 'a'.repeat(201) })).title).toMatch(/200/);
  });

  it('uses the shared price rules', () => {
    expect(validateCourseForm(form({ price: '0.5' })).price).toMatch(/1/);
    expect(validateCourseForm(form({ price: '10.555' })).price).toMatch(/2 decimal/);
    expect(validateCourseForm(form({ price: '499' })).price).toBeUndefined();
  });

  it('refuses a paid course in an unsupported currency but allows it free', () => {
    expect(validateCourseForm(form({ price: '20', currency: 'USD' })).price).toMatch(/INR/);
    expect(validateCourseForm(form({ price: '0', currency: 'USD' })).price).toBeUndefined();
  });

  it('flags untitled lessons and invalid video links per lesson', () => {
    const errors = validateCourseForm(
      form({
        syllabus: [
          { dayNumber: 1, title: 'Ok', youtubeVideoId: VIDEO_ID },
          { dayNumber: 2, title: '', youtubeVideoId: 'not a video' },
        ],
      })
    );
    expect(errors.days[0]).toBeUndefined();
    expect(errors.days[1]?.title).toBeTruthy();
    expect(errors.days[1]?.video).toBeTruthy();
    expect(errorCount(errors)).toBe(2);
  });
});

describe('publishReadiness', () => {
  it('is ready with only the required items, whatever the recommendations say', () => {
    const readiness = publishReadiness(
      form({ description: '', syllabus: [{ dayNumber: 1, title: 'Reading only' }] }),
      'draft',
      false
    );
    expect(readiness.ready).toBe(true);
    expect(readiness.recommended.every((item) => !item.ok)).toBe(true);
  });

  it('requires a draft, a syllabus and a chargeable price', () => {
    const readiness = publishReadiness(form({ syllabus: [], price: '0.5' }), 'draft', true);
    expect(readiness.ready).toBe(false);
    const missing = readiness.required.filter((i) => !i.ok).map((i) => i.id);
    expect(missing).toEqual(['price', 'syllabus']);
  });

  it('is not ready for an unsaved or already published course', () => {
    expect(publishReadiness(form(), undefined, true).ready).toBe(false);
    expect(publishReadiness(form(), 'published', true).ready).toBe(false);
  });

  it('never lists trainer, description or videos as required', () => {
    const ids = publishReadiness(form(), 'draft', true).required.map((i) => i.id);
    expect(ids).not.toContain('trainer');
    expect(ids).not.toContain('description');
    expect(ids).not.toContain('videos');
  });
});

describe('syllabus locks', () => {
  const saved: SyllabusDayDto[] = [
    { id: 'd1', dayNumber: 1, title: 'One' },
    { id: 'd2', dayNumber: 2, title: 'Two' },
    { id: 'd3', dayNumber: 3, title: 'Three' },
  ];

  it('locks days whose session was held or cancelled', () => {
    const locked = lockedDayIds(saved, [
      { dayNumber: 1, status: 'completed' },
      { dayNumber: 2, status: 'scheduled' },
      { dayNumber: 3, status: 'cancelled' },
    ]);
    expect([...locked].sort()).toEqual(['d1', 'd3']);
  });

  it('refuses removing a locked day, or anything that renumbers it', () => {
    const days = toEditorDays(saved);
    const locked = new Set(['d2']);
    expect(syllabusEditProblem(saved, renumber(days.filter((d) => d.id !== 'd2')), locked)).toMatch(
      /can't be removed/
    );
    // Removing Day 1 would shift Day 2 to Day 1.
    expect(syllabusEditProblem(saved, renumber(days.slice(1)), locked)).toMatch(/stay Day 2/);
    // Removing the day after it, or appending, is fine.
    expect(syllabusEditProblem(saved, renumber(days.slice(0, 2)), locked)).toBeNull();
    expect(
      syllabusEditProblem(saved, renumber([...days, newEditorDay(4, 'offline')]), locked)
    ).toBeNull();
  });
});

describe('editor days', () => {
  it('keys saved days by id and new days uniquely', () => {
    const days = toEditorDays([{ id: 'd1', dayNumber: 1, title: 'One' }]);
    expect(days[0]?.key).toBe('d1');
    const a = newEditorDay(2, 'online');
    const b = newEditorDay(3, 'online');
    expect(a.key).not.toBe(b.key);
    expect(a.lessonType).toBe('video');
    expect(newEditorDay(1, 'offline').lessonType).toBe('reading');
  });

  it('infers the lesson type from a saved video', () => {
    const [video, reading] = toEditorDays([
      { id: 'd1', dayNumber: 1, title: 'V', youtubeVideoId: VIDEO_ID },
      { id: 'd2', dayNumber: 2, title: 'R' },
    ]);
    expect(video?.lessonType).toBe('video');
    expect(reading?.lessonType).toBe('reading');
  });
});

describe('toSyllabusInput', () => {
  it('strips editor-only fields and stores bare video ids', () => {
    const [day] = toEditorDays([
      { id: 'd1', dayNumber: 1, title: 'V', youtubeVideoId: `https://youtu.be/${VIDEO_ID}` },
    ]);
    const [sent] = toSyllabusInput([day!], 'online');
    expect(sent).toEqual({ id: 'd1', dayNumber: 1, title: 'V', youtubeVideoId: VIDEO_ID });
  });

  it('sends a reading lesson on an online course without a video', () => {
    const [day] = toEditorDays([{ id: 'd1', dayNumber: 1, title: 'V', youtubeVideoId: VIDEO_ID }]);
    const [sent] = toSyllabusInput([{ ...day!, lessonType: 'reading' }], 'online');
    expect(sent?.youtubeVideoId).toBeUndefined();
  });

  it('keeps videos on an in-person course so switching modes loses nothing', () => {
    const days = toEditorDays([{ id: 'd1', dayNumber: 1, title: 'V', youtubeVideoId: VIDEO_ID }]);
    expect(toSyllabusInput(days, 'offline')[0]?.youtubeVideoId).toBe(VIDEO_ID);
  });
});

describe('asStudentSees', () => {
  it('drops video ids but keeps whether a lesson has a video', () => {
    const course = {
      id: 'c1',
      title: 'C',
      viewerAccess: 'owner',
      syllabus: [
        { id: 'd1', dayNumber: 1, title: 'V', youtubeVideoId: VIDEO_ID },
        { id: 'd2', dayNumber: 2, title: 'R' },
      ],
    } as unknown as CourseDto;
    const seen = asStudentSees(course);
    expect(seen.viewerAccess).toBe('none');
    expect(JSON.stringify(seen)).not.toContain(VIDEO_ID);
    expect(seen.syllabus.map((d) => d.hasVideo)).toEqual([true, false]);
  });
});
