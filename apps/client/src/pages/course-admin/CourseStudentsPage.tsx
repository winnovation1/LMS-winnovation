import { Link, useParams } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useCourse, useMyCourses } from '../../features/course-admin/hooks';
import { CertificateRoster } from '../../features/certificates/CertificateRoster';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import type { RosterEntryDto } from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { useStudioPaths } from '../../features/course-admin/studioPaths';
import { CourseClassActivity } from '../../features/sessions/CourseClassActivity';

/**
 * A course admin's view of the students on one of their courses: completion
 * and certificate status, with manual issuance. The server only serves this
 * roster to the course's owner (or its trainer).
 */
export function CourseStudentsPage() {
  const { id: courseId } = useParams<{ id: string }>();
  const studio = useStudioPaths();
  const { data: course, isLoading, error } = useCourse(courseId);
  const { data: managedCourses = [], isLoading: coursesLoading, error: coursesError } = useMyCourses();
  const allRosters = useQueries({
    queries: managedCourses.map((managedCourse) => ({
      queryKey: ['trainer', 'roster', managedCourse.id],
      queryFn: () => apiRequest<{ roster: RosterEntryDto[] }>(`/api/courses/${managedCourse.id}/roster`).then((response) => response.roster),
      enabled: !courseId,
    })),
  });

  if (!courseId) {
    if (coursesLoading || allRosters.some((query) => query.isLoading)) return <PageLoading />;
    const people = new Map<string, { name: string; email: string; courses: { id: string; title: string }[] }>();
    managedCourses.forEach((managedCourse, index) => {
      for (const student of allRosters[index]?.data ?? []) {
        const row = people.get(student.studentId) ?? { name: student.studentName, email: student.email, courses: [] };
        row.courses.push({ id: managedCourse.id, title: managedCourse.title });
        people.set(student.studentId, row);
      }
    });
    return <div className="space-y-5">
      <PageHeader title="Enrolled students" subtitle={`${people.size} unique student${people.size === 1 ? '' : 's'} across your courses.`} />
      {(coursesError || allRosters.some((query) => query.isError)) && <Card><p role="alert" className="text-sm text-red-700">Some enrolled student rosters could not be loaded. Refresh to try again.</p></Card>}
      <Card>
        {people.size === 0 ? <EmptyState title="No enrolled students yet" /> : <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="border-b border-slate-100 text-xs font-semibold text-slate-500"><tr><th className="py-2 pr-3">Student</th><th className="px-3 py-2">Email</th><th className="py-2 pl-3">Courses</th></tr></thead><tbody className="divide-y divide-slate-100">{[...people.entries()].map(([studentId, student]) => <tr key={studentId}><td className="py-2.5 pr-3 font-medium text-slate-800">{student.name}</td><td className="px-3 py-2.5">{student.email}</td><td className="py-2.5 pl-3">{student.courses.map((item) => <Link key={item.id} to={`/course-admin/courses/${item.id}/students`} className="mr-2 inline-block text-blue-600 hover:underline">{item.title}</Link>)}</td></tr>)}</tbody></table></div>}
      </Card>
    </div>;
  }

  if (isLoading) {
    return <PageLoading />;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        to={courseId ? studio.edit(courseId) : studio.list}
        className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600"
      >
        <ArrowLeft size={13} /> Back to course
      </Link>

      {error || !course || !courseId ? (
        <Card>
          <p className="py-8 text-center text-sm text-red-600">
            {apiErrorMessage(error, "This course couldn't be loaded, or it isn't yours.")}
          </p>
        </Card>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{course.title}</h1>
            <Badge tone="blue">{course.deliveryMode === 'offline' ? 'In person' : 'Online'}</Badge>
          </div>
          <CertificateRoster courseId={courseId} />
          <div className="mt-6">
            <CourseClassActivity courseId={courseId} />
          </div>
        </>
      )}
    </div>
  );
}
