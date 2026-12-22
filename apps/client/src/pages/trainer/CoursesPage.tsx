import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, ClipboardCheck, Laptop, MapPin } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useTeachingCourses } from '../../features/trainer/hooks';
import { useBatches } from '../../features/batches/api';
import { ClassResourcesManager } from '../../features/batches/ClassResourcesManager';
import { useManagedCourseOptions } from '../../features/batches/useManagedCourseOptions';

export function CoursesPage() {
  const { data: courses = [], isLoading } = useTeachingCourses();
  const { data: batches = [], isLoading: batchesLoading } = useBatches();
  const courseOptions = useManagedCourseOptions(courses, batches);

  if (isLoading || batchesLoading) return <PageLoading />;

  return (
    <div className="space-y-6">
      <PageHeader title="Courses & Content" subtitle="Your assigned courses and the class material you share with students." />

      <Card>
        <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900"><BookOpen size={17} /> Courses you teach</h2>
        {courses.length === 0 ? (
          <EmptyState icon={<BookOpen size={26} />} title="No courses assigned" description="A Course Admin or the Super Admin assigns you as a course trainer." />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {courses.map((course) => {
              const courseBatches = batches.filter((b) => b.course?.id === course.id);
              const students = courseBatches.reduce((sum, b) => sum + b.studentCount, 0);
              return (
                <div key={course.id} className="flex flex-col rounded-xl border border-slate-200 p-4">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <p className="font-semibold text-slate-900">{course.title}</p>
                    <Badge tone={course.status === 'published' ? 'green' : 'slate'}>{course.status}</Badge>
                  </div>
                  <p className="flex items-center gap-1 text-xs text-slate-500">
                    {course.deliveryMode === 'online' ? <Laptop size={13} /> : <MapPin size={13} />}
                    {course.deliveryMode === 'online' ? 'Online' : 'Offline'} · {course.syllabus.length} modules
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {courseBatches.length} batch(es){courseBatches.length ? ` · ${students} students` : ''}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2 pt-3">
                    <Link to={`/trainer/courses/${course.id}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      Sessions & roster <ArrowRight size={13} />
                    </Link>
                    {course.deliveryMode === 'offline' && (
                      <Link to={`/trainer/courses/${course.id}?attendance=next`} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
                        <ClipboardCheck size={13} /> Take attendance
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ClassResourcesManager courses={courseOptions} batches={batches} />
    </div>
  );
}
