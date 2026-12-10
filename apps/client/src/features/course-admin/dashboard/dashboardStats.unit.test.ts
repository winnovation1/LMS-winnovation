import { describe, expect, it } from 'vitest';
import type { CourseAdminCourseDto } from '@forge-loom/shared-types';
import {
  completionLabel,
  completionPercent,
  coursesWithStudents,
  filterCourses,
  formatRevenue,
  greeting,
  recentlyUpdated,
  summarizeCourses,
  timeAgo,
} from './dashboardStats';

function course(overrides: Partial<CourseAdminCourseDto> & { id: string }): CourseAdminCourseDto {
  return {
    title: `Course ${overrides.id}`,
    deliveryMode: 'online',
    durationHours: 10,
    durationDays: 5,
    price: 0,
    currency: 'INR',
    status: 'published',
    syllabus: [],
    trainerId: null,
    trainerEmail: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    stats: { enrolledCount: 0, completedCount: 0, pendingPaymentCount: 0, revenue: 0 },
    ...overrides,
  } as CourseAdminCourseDto;
}

const stats = (enrolledCount: number, completedCount: number, revenue = 0) => ({
  enrolledCount,
  completedCount,
  pendingPaymentCount: 0,
  revenue,
});

describe('summarizeCourses', () => {
  it('counts statuses, enrollments, completions and revenue from the real stats', () => {
    const summary = summarizeCourses([
      course({ id: 'a', status: 'published', stats: stats(4, 1, 2000) }),
      course({ id: 'b', status: 'draft' }),
      course({ id: 'c', status: 'archived', stats: stats(1, 1, 500) }),
    ]);
    expect(summary.total).toBe(3);
    expect(summary.byStatus).toEqual({ draft: 1, published: 1, archived: 1 });
    expect(summary.enrolled).toBe(5);
    expect(summary.completed).toBe(2);
    expect(summary.completionRate).toBe(40);
    expect(summary.revenue).toEqual([{ currency: 'INR', amount: 2500 }]);
  });

  it('has no completion rate without enrollments, and is empty for no courses', () => {
    const summary = summarizeCourses([]);
    expect(summary).toMatchObject({ total: 0, enrolled: 0, completionRate: null, revenue: [] });
    expect(formatRevenue(summary.revenue)).toMatch(/0/);
  });

  it('keeps revenue per currency instead of adding different currencies', () => {
    const summary = summarizeCourses([
      course({ id: 'a', stats: stats(1, 0, 100) }),
      course({ id: 'b', currency: 'usd', stats: stats(1, 0, 20) }),
    ]);
    expect(summary.revenue.map((r) => r.currency)).toEqual(['INR', 'USD']);
    expect(formatRevenue(summary.revenue)).toContain(' + ');
  });
});

describe('course list helpers', () => {
  const courses = [
    course({
      id: 'a',
      title: 'React basics',
      status: 'published',
      trainerEmail: 'ana@x.dev',
      updatedAt: '2026-12-03T00:00:00Z',
      stats: stats(3, 0),
    }),
    course({ id: 'b', title: 'AWS', status: 'draft', updatedAt: '2026-12-05T00:00:00Z' }),
    course({
      id: 'c',
      title: 'Go',
      status: 'archived',
      updatedAt: '2026-12-04T00:00:00Z',
      stats: stats(5, 5),
    }),
  ];

  it('filters by status tab and searches title or trainer', () => {
    expect(filterCourses(courses, 'draft', '').map((c) => c.id)).toEqual(['b']);
    expect(filterCourses(courses, 'all', 'ANA@').map((c) => c.id)).toEqual(['a']);
    expect(filterCourses(courses, 'archived', 'react')).toEqual([]);
  });

  it('orders recently updated courses newest first', () => {
    expect(recentlyUpdated(courses, 2).map((c) => c.id)).toEqual(['b', 'c']);
  });

  it('lists only courses with students, most first', () => {
    expect(coursesWithStudents(courses).map((c) => c.id)).toEqual(['c', 'a']);
  });

  it('shows a dash for completion with nobody enrolled', () => {
    expect(completionLabel(courses[1]!)).toBe('—');
    expect(completionLabel(courses[2]!)).toBe('100%');
    expect(completionPercent(courses[1]!)).toBeNull();
    expect(completionPercent(course({ id: 'd', stats: stats(3, 1) }))).toBe(33);
  });
});

describe('time and greeting', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  it('describes how long ago a course changed', () => {
    expect(timeAgo('2026-12-07T11:59:30Z', now)).toBe('just now');
    expect(timeAgo('2026-12-07T09:00:00Z', now)).toBe('3 hours ago');
    expect(timeAgo('2026-12-06T12:00:00Z', now)).toBe('yesterday');
  });

  it('greets by local time of day', () => {
    expect(greeting(new Date(2026, 11, 7, 9))).toBe('Good morning');
    expect(greeting(new Date(2026, 11, 7, 14))).toBe('Good afternoon');
    expect(greeting(new Date(2026, 11, 7, 20))).toBe('Good evening');
  });
});
