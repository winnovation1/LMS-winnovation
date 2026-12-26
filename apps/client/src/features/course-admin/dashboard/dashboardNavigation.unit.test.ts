import { describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router-dom';
import { COURSE_ADMIN_DASHBOARD_LINKS } from './dashboardNavigation';

const courseAdminRoutes = [
  { path: '/course-admin/courses' },
  { path: '/course-admin/batches' },
  { path: '/course-admin/students' },
  { path: '/course-admin/progress' },
  { path: '/course-admin/assessments' },
  { path: '/course-admin/scheduling' },
];

describe('Course Admin dashboard card destinations', () => {
  it('routes all nine cards to existing Course Admin pages', () => {
    const links = Object.values(COURSE_ADMIN_DASHBOARD_LINKS);
    expect(links).toHaveLength(9);
    for (const link of links) {
      const { pathname } = new URL(link, 'http://localhost');
      expect(matchRoutes(courseAdminRoutes, pathname), link).not.toBeNull();
    }
  });

  it('applies the active batch and pending/class assignment filters', () => {
    expect(new URL(COURSE_ADMIN_DASHBOARD_LINKS.activeBatches, 'http://localhost').searchParams.get('state')).toBe('running');
    for (const link of [COURSE_ADMIN_DASHBOARD_LINKS.toGrade, COURSE_ADMIN_DASHBOARD_LINKS.classWorkToGrade]) {
      expect(new URL(link, 'http://localhost').searchParams.get('status')).toBe('pending');
    }
    for (const link of [COURSE_ADMIN_DASHBOARD_LINKS.classAssignments, COURSE_ADMIN_DASHBOARD_LINKS.classSubmissions, COURSE_ADMIN_DASHBOARD_LINKS.classWorkToGrade]) {
      const params = new URL(link, 'http://localhost').searchParams;
      expect(params.get('source')).toBe('class');
      expect(params.get('type')).toBe('assignment');
    }
    expect(new URL(COURSE_ADMIN_DASHBOARD_LINKS.classSubmissions, 'http://localhost').searchParams.get('view')).toBe('submissions');
  });
});
