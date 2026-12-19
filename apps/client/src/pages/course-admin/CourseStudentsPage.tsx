import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useCourse } from '../../features/course-admin/hooks';
import { CertificateRoster } from '../../features/certificates/CertificateRoster';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { PageLoading } from '../../components/ui/PageLoading';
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
