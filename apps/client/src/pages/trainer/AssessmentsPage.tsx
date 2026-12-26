import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useTeachingCourses } from '../../features/trainer/hooks';
import { useBatches } from '../../features/batches/api';
import { AssessmentsManager } from '../../features/batches/AssessmentsManager';
import { useManagedCourseOptions } from '../../features/batches/useManagedCourseOptions';

export function AssessmentsPage() {
  const [params] = useSearchParams();
  const { data: courses, isLoading } = useTeachingCourses();
  const { data: batches = [], isLoading: batchesLoading } = useBatches();
  const options = useManagedCourseOptions(courses, batches);
  if (isLoading || batchesLoading) return <PageLoading />;
  return (
    <div>
      <PageHeader title="Assessments" subtitle="Create assignments, quizzes and exams; review submissions and grade with feedback." />
      <AssessmentsManager courses={options} batches={batches} focusId={params.get('open')} initialFilter={params.get('status') === 'pending' ? 'pending' : 'all'} />
    </div>
  );
}
