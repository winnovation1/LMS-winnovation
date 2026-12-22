import { PageHeader } from '../../components/ui/PageHeader';
import { TeamsManager } from '../../features/batches/TeamsManager';

export function TeamsPage() {
  return (
    <div>
      <PageHeader title="Manage Teams" subtitle="Create Citadel teams, add students and assign a mentor and trainer." />
      <TeamsManager />
    </div>
  );
}
