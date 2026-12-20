import { Link, useParams } from 'react-router-dom';
import { Eye } from 'lucide-react';
import { useCourse } from '../../features/course-admin/hooks';
import { asStudentSees } from '../../features/course-admin/courseForm';
import { CoursePreviewContent } from '../../features/catalog/CoursePreviewContent';
import { formatCoursePrice } from '../../lib/formatPrice';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PageLoading } from '../../components/ui/PageLoading';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { useStudioPaths } from '../../features/course-admin/studioPaths';

/**
 * How a course looks to a student who hasn't enrolled yet — the catalog's
 * course page. Read-only: it uses the owner-only course endpoint the editor
 * already loads, calls no student or enrollment API, and so can't enroll,
 * record progress or issue anything. Video ids are dropped before rendering,
 * as the student page never has them.
 */
export function CoursePreviewPage() {
  const { id } = useParams<{ id: string }>();
  const studio = useStudioPaths();
  const { data: course, isLoading, error } = useCourse(id);
  const editUrl = id ? studio.edit(id) : studio.list;

  if (isLoading) return <PageLoading />;

  if (error || !course) {
    return (
      <div className="mx-auto max-w-3xl">
        <Card className="py-10 text-center">
          <p className="text-sm text-red-600">
            {apiErrorMessage(error, "This course couldn't be loaded, or it isn't yours.")}
          </p>
          <Link
            to={studio.list}
            className="mt-4 inline-block text-sm text-blue-600 hover:underline"
          >
            Back to My Courses
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <CoursePreviewContent
      course={asStudentSees(course)}
      back={{ to: editUrl, label: 'Back to editor' }}
      notice={
        <div
          role="note"
          className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900"
        >
          <Eye size={16} aria-hidden className="shrink-0" />
          <span className="min-w-0 flex-1">
            <strong>Student preview</strong> of the last saved version
            {course.status !== 'published'
              ? ` — this course is ${course.status}, so students can't see it in the catalog yet`
              : ''}
            . Enrolling is disabled here.
          </span>
        </div>
      }
      action={
        <Card className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-slate-900">Enroll to unlock the lessons</p>
              <p className="text-sm text-slate-500">
                {course.price === 0
                  ? 'This course is free.'
                  : `One-time payment of ${formatCoursePrice(course.price, course.currency)}.`}
              </p>
            </div>
            <Button disabled title="Disabled in preview">
              {course.price === 0 ? 'Enroll for Free' : 'Enroll Now'}
            </Button>
          </div>
        </Card>
      }
    />
  );
}
