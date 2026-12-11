import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Layers, TrendingUp, Users } from 'lucide-react';
import { PageHeader, LoadError } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { StatCard } from '../../components/ui/StatCard';
import { apiRequest } from '../../lib/apiClient';
import { errorText } from '../../features/batches/errorText';
import { useBatches } from '../../features/batches/api';
import { BatchList } from '../../features/batches/BatchList';
import { BatchDetailModal } from '../../features/batches/BatchDetailModal';

interface PersonOption {
  id: string;
  name: string;
  email: string;
}

export function BatchesPage() {
  const { data: batches = [], isLoading, error: batchesError, refetch: batchesRefetch } = useBatches();
  const { data: options } = useQuery({
    queryKey: ['teams', 'options'],
    queryFn: () => apiRequest<{ students: PersonOption[] }>('/api/teams/options'),
  });
  const [openId, setOpenId] = useState<string | null>(null);

  if (isLoading) return <PageLoading />;
  const students = batches.reduce((sum, b) => sum + b.studentCount, 0);
  const avg = batches.length ? Math.round(batches.reduce((s, b) => s + b.progressPercent, 0) / batches.length) : 0;

  return (
    <div>
      <PageHeader title="Batches" subtitle="Your college's batches. Enroll your students by search, email or Excel sheet." />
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
        emptyDescription="The Super Admin creates batches for your college."
      />
      {batchesError && (
        <LoadError message={errorText(batchesError, "Couldn't load this page.")} onRetry={() => void batchesRefetch()} />
      )}
      <BatchDetailModal batchId={openId} onClose={() => setOpenId(null)} canManageMembers candidates={options?.students ?? []} />
    </div>
  );
}
