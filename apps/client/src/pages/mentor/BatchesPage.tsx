import { useState } from 'react';
import { PageHeader, LoadError } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { errorText } from '../../features/batches/errorText';
import { useBatches } from '../../features/batches/api';
import { BatchList } from '../../features/batches/BatchList';
import { BatchDetailModal } from '../../features/batches/BatchDetailModal';

export function BatchesPage() {
  const { data: batches = [], isLoading, error: batchesError, refetch: batchesRefetch } = useBatches();
  const [openId, setOpenId] = useState<string | null>(null);
  if (isLoading) return <PageLoading />;
  return (
    <div>
      <PageHeader title="My Batches" subtitle="Batches you mentor — course, trainer, students and their progress." />
      <BatchList
        batches={batches}
        onOpen={(b) => setOpenId(b.id)}
        emptyTitle="No batches assigned to you yet"
        emptyDescription="A Course Admin or Forge Admin can assign you to a batch."
      />
      {batchesError && (
        <LoadError message={errorText(batchesError, "Couldn't load this page.")} onRetry={() => void batchesRefetch()} />
      )}
      <BatchDetailModal batchId={openId} onClose={() => setOpenId(null)} canManageMembers={false} />
    </div>
  );
}
