import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Archive, ArchiveRestore, Pencil, Plus } from 'lucide-react';
import type { CohortDto } from '@forge-loom/shared-types';
import { Button } from '../../components/ui/Button';
import { LoadError, PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import {
  useBatchOptions,
  useBatches,
  useUpdateBatch,
} from '../../features/batches/api';
import { BatchDetailModal } from '../../features/batches/BatchDetailModal';
import { BatchFormModal } from '../../features/batches/BatchFormModal';
import { BatchList } from '../../features/batches/BatchList';
import { errorText } from '../../features/batches/errorText';
import { batchStatus } from '../../features/batches/format';

export function BatchesPage() {
  const [params] = useSearchParams();
  const runningOnly = params.get('state') === 'running';
  const { data: batches = [], isLoading, error: batchesError, refetch } = useBatches();
  const updateBatch = useUpdateBatch();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CohortDto | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const openBatch = batches.find((batch) => batch.id === openId);
  const visibleBatches = runningOnly
    ? batches.filter((batch) => batchStatus(batch.startDate, batch.endDate, new Date(), batch.status).label === 'Running')
    : batches;
  const { data: batchOptions, error: optionsError } = useBatchOptions(
    openBatch?.collegeId,
    Boolean(openBatch)
  );
  const candidates = useMemo(
    () => (batchOptions?.students ?? []).map(({ id, name, email }) => ({ id, name, email })),
    [batchOptions?.students]
  );

  function openCreateForm() {
    setEditing(null);
    setError('');
    setNotice('');
    setFormOpen(true);
  }

  function changeStatus(batch: CohortDto) {
    const status = batch.status === 'active' ? 'archived' : 'active';
    if (
      status === 'archived' &&
      !window.confirm(`Archive ${batch.name}? Its members and course progress will be kept.`)
    ) {
      return;
    }
    setError('');
    setNotice('');
    updateBatch.mutate(
      { id: batch.id, status },
      {
        onSuccess: () => setNotice(`${batch.name} ${status === 'archived' ? 'archived' : 'reactivated'}.`),
        onError: (err) => setError(errorText(err, "The batch status couldn't be changed.")),
      }
    );
  }

  if (isLoading) return <PageLoading />;

  return (
    <div>
      <PageHeader
        title="Batches"
        subtitle="Create and manage batches for your courses, assign mentors and students, and review batch progress."
        actions={
          <Button onClick={openCreateForm}>
            <Plus size={16} /> Create Batch
          </Button>
        }
      />

      {batchesError && (
        <LoadError
          message={errorText(batchesError, "Couldn't load this page.")}
          onRetry={() => void refetch()}
        />
      )}
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}
      {openBatch && optionsError && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorText(optionsError, "Eligible students couldn't be loaded.")}
        </p>
      )}

      <BatchList
        batches={visibleBatches}
        onOpen={(batch) => setOpenId(batch.id)}
        emptyTitle={runningOnly ? 'No active batches are running right now' : 'No batches on your courses yet'}
        emptyDescription={runningOnly ? 'Upcoming, ended and archived batches are hidden by this dashboard filter.' : 'Create a batch to connect one of your courses with a college, mentor and students.'}
        emptyAction={<Button onClick={openCreateForm}><Plus size={16} /> Create Batch</Button>}
        renderActions={(batch) => (
          <>
            <button
              type="button"
              title="Edit batch"
              onClick={() => {
                setError('');
                setNotice('');
                setEditing(batch);
                setFormOpen(true);
              }}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              title={batch.status === 'active' ? 'Archive batch' : 'Reactivate batch'}
              disabled={updateBatch.isPending}
              onClick={() => changeStatus(batch)}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
            >
              {batch.status === 'active' ? <Archive size={14} /> : <ArchiveRestore size={14} />}
            </button>
          </>
        )}
      />

      <BatchFormModal
        open={formOpen}
        batch={editing}
        courseAdminMode
        onClose={() => setFormOpen(false)}
        onSaved={(saved) => {
          setNotice(`Batch ${editing ? 'updated' : 'created'}: ${saved.name}.`);
          setEditing(null);
        }}
      />
      <BatchDetailModal
        batchId={openId}
        onClose={() => setOpenId(null)}
        canManageMembers
        canManageMentor
        candidates={candidates}
        allowCreateAccounts={false}
      />
    </div>
  );
}
