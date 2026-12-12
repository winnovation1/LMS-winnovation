import { Role } from '@forge-loom/shared-types';
import { useAuth } from '../../auth/AuthContext';

/**
 * The course editor, preview and roster pages are shared by Course Admins
 * (/course-admin/...) and the Super Admin (/admin/...). Links inside them
 * go through these helpers so each role stays inside its own panel.
 */
export function useStudioPaths() {
  const { user } = useAuth();
  const root = user?.role === Role.ForgeAdmin ? '/admin' : '/course-admin';
  return {
    list: `${root}/courses`,
    create: `${root}/courses/new`,
    edit: (id: string) => `${root}/courses/${id}/edit`,
    preview: (id: string) => `${root}/courses/${id}/preview`,
    students: (id: string) => `${root}/courses/${id}/students`,
  };
}
