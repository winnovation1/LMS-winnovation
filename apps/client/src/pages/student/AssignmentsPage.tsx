import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { StudentAssignmentsList } from '../../features/batches/StudentClassroom';

export function AssignmentsPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Assignments" subtitle="Assignments, quizzes and exams from your courses and batches — submit work and see grades." />
      <Card>
        <StudentAssignmentsList />
      </Card>
    </div>
  );
}
