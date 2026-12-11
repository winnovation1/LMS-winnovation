import { useState } from 'react';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useBatches } from '../../features/batches/api';
import { BatchList } from '../../features/batches/BatchList';
import { BatchDetailModal } from '../../features/batches/BatchDetailModal';

export function BatchesPage() {
  const { data: batches = [], isLoading } = useBatches();
  const [openId, setOpenId] = useState<string | null>(null);
  if (isLoading) return <PageLoading />;
  return (
    <div>
      <PageHeader title="My Batches" subtitle="Batches you mentor — course, trainer, students and their progress." />
      <BatchList
        batches={batches}
        onOpen={(b) => setOpenId(b.id)}
        emptyTitle="No batches assigned to you yet"
        emptyDescription="The Super Admin assigns mentors to batches."
      />
      <BatchDetailModal batchId={openId} onClose={() => setOpenId(null)} canManageMembers={false} />
    </div>
  );
}
