import { PageHeader } from '../../components/ui/PageHeader';
import { TeamsManager } from '../../features/batches/TeamsManager';
import { useAuth } from '../../auth/AuthContext';

export function TeamsPage() {
  const { user } = useAuth();
  return (
    <div>
      <PageHeader title="Teams" subtitle="Teams you train — students, mentor and trainer." />
      <TeamsManager selfTrainerEmail={user?.email} description="Teams you are the trainer of. New teams are created with you as their trainer." />
    </div>
  );
}
