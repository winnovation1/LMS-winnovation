import { useState } from 'react';
import { Layers, TrendingUp, Users } from 'lucide-react';
import { PageHeader, LoadError } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { StatCard } from '../../components/ui/StatCard';
import { errorText } from '../../features/batches/errorText';
import { useBatches } from '../../features/batches/api';
import { BatchList } from '../../features/batches/BatchList';
import { BatchDetailModal } from '../../features/batches/BatchDetailModal';

export function BatchesPage() {
  const { data: batches = [], isLoading, error: batchesError, refetch: batchesRefetch } = useBatches();
  const [openId, setOpenId] = useState<string | null>(null);

  if (isLoading) return <PageLoading />;
  const students = batches.reduce((sum, b) => sum + b.studentCount, 0);
  const avg = batches.length ? Math.round(batches.reduce((s, b) => s + b.progressPercent, 0) / batches.length) : 0;

  return (
    <div>
      <PageHeader title="Batches" subtitle="Your college's batches — course, trainer, mentor, students, dates and progress. Course Admins and Forge Admin manage batch membership." />
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={Layers} label="Batches" value={String(batches.length)} />
        <StatCard icon={Users} iconClassName="bg-emerald-50 text-emerald-600" label="Students in batches" value={String(students)} />
        <StatCard icon={TrendingUp} iconClassName="bg-violet-50 text-violet-600" label="Average progress" value={`${avg}%`} />
      </div>
      <BatchList
        batches={batches}
        showCollege={false}
        onOpen={(b) => setOpenId(b.id)}
        emptyTitle="No batches yet"
        emptyDescription="Course Admins create batches for their courses at your college."
      />
      {batchesError && (
        <LoadError message={errorText(batchesError, "Couldn't load this page.")} onRetry={() => void batchesRefetch()} />
      )}
      <BatchDetailModal batchId={openId} onClose={() => setOpenId(null)} canManageMembers={false} />
    </div>
  );
}
