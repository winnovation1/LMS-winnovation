import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, Pencil, Plus, Trash2 } from 'lucide-react';
import type { CohortDto } from '@forge-loom/shared-types';
import { Button } from '../../components/ui/Button';
import { PageHeader, SELECT_CLASS, LoadError } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import {
  useAdvanceBatchPhase,
  useBatches,
  useColleges,
  useDeleteBatch,
  usePeople,
} from '../../features/batches/api';
import { BatchList } from '../../features/batches/BatchList';
import { BatchFormModal } from '../../features/batches/BatchFormModal';
import { BatchDetailModal } from '../../features/batches/BatchDetailModal';
import { errorText } from '../../features/batches/errorText';


export function BatchesPage() {
  const [collegeId, setCollegeId] = useState('');
  const { data: batches = [], isLoading, error: batchesError, refetch: batchesRefetch } = useBatches({ collegeId: collegeId || undefined });
  const { data: colleges = [] } = useColleges();
  const { data: students = [] } = usePeople('student');
  const deleteBatch = useDeleteBatch();
  const advance = useAdvanceBatchPhase();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CohortDto | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();

  // /admin/batches?new=1 (header shortcut) opens the create form.
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditing(null);
      setFormOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const openBatch = batches.find((b) => b.id === openId);
  const candidates = useMemo(
    () =>
      students
        .filter((s) => s.status !== 'suspended' && (!openBatch || s.collegeId === openBatch.collegeId))
        .map((s) => ({ id: s.id, name: s.name, email: s.email })),
    [students, openBatch]
  );

  function remove(batch: CohortDto) {
    if (!window.confirm(`Delete ${batch.name}? Students keep their course enrollments and progress.`)) return;
    setError('');
    deleteBatch.mutate(batch.id, { onError: (err) => setError(errorText(err, "Couldn't delete the batch.")) });
  }

  if (isLoading) return <PageLoading />;

  return (
    <div>
      <PageHeader
        title="Batch Management"
        subtitle="Create batches, assign course, trainer and mentor, and enroll students."
        actions={
          <>
            <select className={`${SELECT_CLASS} w-auto`} value={collegeId} onChange={(e) => setCollegeId(e.target.value)}>
              <option value="">All colleges</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <Button onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus size={16} /> Create Batch
            </Button>
          </>
        }
      />
      {batchesError && (
        <LoadError message={errorText(batchesError, "Couldn't load this page.")} onRetry={() => void batchesRefetch()} />
      )}

      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <BatchList
        batches={batches}
        onOpen={(b) => setOpenId(b.id)}
        emptyDescription="Create the first batch to connect a course, trainer, mentor and students."
        emptyAction={<Button onClick={() => setFormOpen(true)}><Plus size={16} /> Create Batch</Button>}
        renderActions={(b) => (
          <>
            {b.phase !== 'citadel' && (
              <button
                type="button"
                title={`Advance to ${b.phase === 'activation' ? 'Bootcamp' : 'Citadel'}`}
                disabled={advance.isPending}
                onClick={() => {
                  setError('');
                  advance.mutate(
                    { id: b.id, phase: b.phase === 'activation' ? 'bootcamp' : 'citadel' },
                    { onError: (err) => setError(errorText(err, "Couldn't change the phase.")) }
                  );
                }}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Phase <ArrowRight size={12} />
              </button>
            )}
            <button type="button" title="Edit batch" onClick={() => { setEditing(b); setFormOpen(true); }} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
              <Pencil size={14} />
            </button>
            <button type="button" title="Delete batch" onClick={() => remove(b)} className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600">
              <Trash2 size={14} />
            </button>
          </>
        )}
      />

      <BatchFormModal open={formOpen} batch={editing} onClose={() => setFormOpen(false)} />
      <BatchDetailModal batchId={openId} onClose={() => setOpenId(null)} canManageMembers candidates={candidates} />
    </div>
  );
}
