import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useMyCourses } from '../../features/course-admin/hooks';
import { useBatches } from '../../features/batches/api';
import { AssessmentsManager } from '../../features/batches/AssessmentsManager';

export function AssessmentsPage() {
  const [params] = useSearchParams();
  const { data: courses = [], isLoading } = useMyCourses();
  const { data: batches = [], isLoading: batchesLoading } = useBatches();
  if (isLoading || batchesLoading) return <PageLoading />;
  return (
    <div>
      <PageHeader title="Assessments" subtitle="Quizzes, exams and assignments with passing scores, submissions and grading." />
      <AssessmentsManager
        courses={courses.filter((c) => c.status !== 'archived')}
        batches={batches}
        focusId={params.get('open')}
        initialFilter={params.get('status') === 'pending' ? 'pending' : 'all'}
        typeFilter={params.get('type') === 'assignment' ? 'assignment' : undefined}
        classOnly={params.get('source') === 'class'}
        submissionsOnly={params.get('view') === 'submissions'}
      />
    </div>
  );
}
