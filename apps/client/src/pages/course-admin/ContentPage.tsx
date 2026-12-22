import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useMyCourses } from '../../features/course-admin/hooks';
import { useBatches } from '../../features/batches/api';
import { ClassResourcesManager } from '../../features/batches/ClassResourcesManager';

export function ContentPage() {
  const { data: courses = [], isLoading } = useMyCourses();
  const { data: batches = [], isLoading: batchesLoading } = useBatches();
  if (isLoading || batchesLoading) return <PageLoading />;
  return (
    <div>
      <PageHeader title="Course Content" subtitle="Common PDFs, slides, notes and links for the students of your courses. Lesson videos live in each course's syllabus." />
      <ClassResourcesManager courses={courses.filter((c) => c.status !== 'archived')} batches={batches} />
    </div>
  );
}
