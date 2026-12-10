import { describe, expect, it } from 'vitest';
import type { CourseDto } from '@forge-loom/shared-types';
import {
  accessStateByCourse,
  catalogQueryString,
  DEFAULT_FILTERS,
  durationLabel,
  filtersFromParams,
  hasActiveFilters,
  hasCourseAccess,
  lessonsLabel,
  paramsFromFilters,
  primaryActionLabel,
  trainerLabel,
} from './catalogFilters';

describe('filters ↔ URL', () => {
  it('reads filters from the URL and round-trips them', () => {
    const filters = filtersFromParams(
      new URLSearchParams('q=sql&mode=offline&price=free&sort=price_asc')
    );
    expect(filters).toEqual({
      q: 'sql',
      deliveryMode: 'offline',
      price: 'free',
      sort: 'price_asc',
    });
    expect(paramsFromFilters(filters).toString()).toBe(
      'q=sql&mode=offline&price=free&sort=price_asc'
    );
  });

  it('falls back to defaults for unknown or tampered values', () => {
    expect(filtersFromParams(new URLSearchParams('mode=hybrid&price=cheap&sort=popular'))).toEqual(
      DEFAULT_FILTERS
    );
  });

  it('caps an over-long search from the URL', () => {
    expect(filtersFromParams(new URLSearchParams(`q=${'a'.repeat(300)}`)).q).toHaveLength(100);
  });

  it('keeps URLs clean: defaults and blank searches are left out', () => {
    expect(paramsFromFilters({ ...DEFAULT_FILTERS, q: '   ' }).toString()).toBe('');
  });

  it('knows when filters are active (sorting alone is not a filter)', () => {
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, sort: 'title_asc' })).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, price: 'free' })).toBe(true);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, q: 'react' })).toBe(true);
  });
});

describe('catalogQueryString', () => {
  it('maps filters to the API query, with the page cursor', () => {
    expect(
      catalogQueryString(
        { q: ' sql ', deliveryMode: 'online', price: 'paid', sort: 'duration_asc' },
        12,
        'abc'
      )
    ).toBe('limit=12&q=sql&deliveryMode=online&price=paid&sort=duration_asc&cursor=abc');
  });

  it('sends only the page size for the default first page', () => {
    expect(catalogQueryString(DEFAULT_FILTERS, 12, null)).toBe('limit=12');
  });
});

describe('accessStateByCourse', () => {
  it('maps each enrollment status to an access state', () => {
    const states = accessStateByCourse([
      { courseId: 'a', status: 'active' },
      { courseId: 'b', status: 'completed' },
      { courseId: 'c', status: 'pending_payment' },
      { courseId: 'd', status: 'refunded' },
    ]);
    expect(Object.fromEntries(states)).toEqual({
      a: 'enrolled',
      b: 'completed',
      c: 'pending_payment',
    });
    expect(states.get('d')).toBeUndefined();
  });

  it('the enrollment granting the most access wins, whatever the order', () => {
    expect(
      accessStateByCourse([
        { courseId: 'a', status: 'refunded' },
        { courseId: 'a', status: 'active' },
        { courseId: 'a', status: 'pending_payment' },
      ]).get('a')
    ).toBe('enrolled');
  });

  it('only active and completed enrollments open the course', () => {
    expect(hasCourseAccess('enrolled')).toBe(true);
    expect(hasCourseAccess('completed')).toBe(true);
    expect(hasCourseAccess('pending_payment')).toBe(false);
    expect(hasCourseAccess('none')).toBe(false);
  });
});

describe('primaryActionLabel', () => {
  it.each([
    ['enrolled', false, 'Continue learning'],
    ['completed', false, 'Review course'],
    ['pending_payment', false, 'Complete payment'],
    ['none', true, 'Enroll for free'],
    ['none', false, 'Enroll now'],
  ] as const)('%s (free=%s) → %s', (state, isFree, label) => {
    expect(primaryActionLabel(state, isFree)).toBe(label);
  });
});

describe('card facts', () => {
  const course = (overrides: Partial<CourseDto> = {}) =>
    ({
      deliveryMode: 'online',
      durationDays: 5,
      durationHours: 1,
      trainerId: null,
      syllabus: [
        { dayNumber: 1, title: 'A', hasVideo: true },
        { dayNumber: 2, title: 'B', hasVideo: false },
      ],
      ...overrides,
    }) as CourseDto;

  it('formats duration with singulars', () => {
    expect(durationLabel(course())).toBe('5 days · 1 hour');
  });

  it('counts lessons and video lessons online, sessions offline', () => {
    expect(lessonsLabel(course())).toBe('2 lessons · 1 with video');
    expect(lessonsLabel(course({ deliveryMode: 'offline' }))).toBe('2 sessions');
    expect(lessonsLabel(course({ syllabus: [] }))).toBe('Syllabus coming soon');
  });

  it('describes the trainer without any personal details', () => {
    expect(trainerLabel(course())).toBe('Trainer to be announced');
    expect(
      trainerLabel(
        course({
          publicInfo: {
            offeredBy: null,
            trainer: { assigned: true, expertise: ['SQL', 'Python'] },
          },
        })
      )
    ).toBe('Trainer assigned · SQL, Python');
    expect(
      trainerLabel(
        course({ publicInfo: { offeredBy: null, trainer: { assigned: true, expertise: [] } } })
      )
    ).toBe('Trainer assigned');
  });
});
