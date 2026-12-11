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
      <PageHeader title="Batches" subtitle="Batches running your courses — trainers, mentors, students and progress." />
      <BatchList
        batches={batches}
        onOpen={(b) => setOpenId(b.id)}
        emptyTitle="No batches on your courses yet"
        emptyDescription="Batches are created by the Super Admin and linked to a course."
      />
      <BatchDetailModal batchId={openId} onClose={() => setOpenId(null)} canManageMembers={false} />
    </div>
  );
}
