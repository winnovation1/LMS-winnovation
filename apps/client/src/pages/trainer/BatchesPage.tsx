import { useState } from 'react';
import { PageHeader, LoadError } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { StatCard } from '../../components/ui/StatCard';
import { Layers, TrendingUp, Users } from 'lucide-react';
import { errorText } from '../../features/batches/errorText';
import { useBatches } from '../../features/batches/api';
import { BatchList } from '../../features/batches/BatchList';
import { BatchDetailModal } from '../../features/batches/BatchDetailModal';

export function BatchesPage() {
  const { data: batches = [], isLoading, error: batchesError, refetch: batchesRefetch } = useBatches();
  const [openId, setOpenId] = useState<string | null>(null);

  const openBatch = batches.find((b) => b.id === openId);

  if (isLoading) return <PageLoading />;

  const totalStudents = batches.reduce((sum, b) => sum + b.studentCount, 0);
  const avgProgress = batches.length
    ? Math.round(batches.reduce((sum, b) => sum + b.progressPercent, 0) / batches.length)
    : 0;

  return (
    <div>
      <PageHeader title="My Batches" subtitle="View students per batch, course, mentor and batch progress." />
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={Layers} label="Batches" value={String(batches.length)} />
        <StatCard icon={Users} iconClassName="bg-emerald-50 text-emerald-600" label="Students in batches" value={String(totalStudents)} />
        <StatCard icon={TrendingUp} iconClassName="bg-violet-50 text-violet-600" label="Average progress" value={`${avgProgress}%`} />
      </div>
      <BatchList
        batches={batches}
        onOpen={(b) => setOpenId(b.id)}
        emptyTitle="No batches assigned yet"
        emptyDescription="A Course Admin or Forge Admin can assign you to a batch. It will appear here."
      />
      {batchesError && (
        <LoadError message={errorText(batchesError, "Couldn't load this page.")} onRetry={() => void batchesRefetch()} />
      )}
      <BatchDetailModal
        batchId={openId}
        onClose={() => setOpenId(null)}
        canManageMembers={false}
      />
    </div>
  );
}
