import { useMemo } from 'react';
import type { CohortDto } from '@forge-loom/shared-types';

/**
 * Courses a trainer / course admin can share content and set assessments on:
 * the courses they own or teach plus the courses of batches they run.
 */
export function useManagedCourseOptions(
  courses: { id: string; title: string }[] | undefined,
  batches: CohortDto[] | undefined
) {
  return useMemo(() => {
    const map = new Map<string, { id: string; title: string }>();
    (courses ?? []).forEach((c) => map.set(c.id, { id: c.id, title: c.title }));
    (batches ?? []).forEach((b) => {
      if (b.course) map.set(b.course.id, { id: b.course.id, title: b.course.title });
    });
    return [...map.values()].sort((a, b) => a.title.localeCompare(b.title));
  }, [courses, batches]);
}
