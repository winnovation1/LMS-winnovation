import { useState, type ReactNode } from 'react';
import { Layers, Search, Users } from 'lucide-react';
import type { CohortDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState, SELECT_CLASS } from '../../components/ui/PageHeader';
import { batchStatus, formatDate, PHASE_LABEL, PHASE_TONE } from './format';

interface BatchListProps {
  batches: CohortDto[];
  onOpen: (batch: CohortDto) => void;
  /** Extra per-batch buttons (edit / delete / advance phase). */
  renderActions?: (batch: CohortDto) => ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  showCollege?: boolean;
}

export function BatchList({
  batches,
  onOpen,
  renderActions,
  emptyTitle = 'No batches yet',
  emptyDescription,
  emptyAction,
  showCollege = true,
}: BatchListProps) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');

  const q = query.trim().toLowerCase();
  const filtered = batches.filter((b) => {
    const matches =
      !q ||
      b.name.toLowerCase().includes(q) ||
      (b.course?.title.toLowerCase().includes(q) ?? false) ||
      (b.trainer?.name.toLowerCase().includes(q) ?? false) ||
      (b.collegeName?.toLowerCase().includes(q) ?? false);
    const st = batchStatus(b.startDate, b.endDate, new Date(), b.status).label.toLowerCase();
    return matches && (status === 'all' || st === status);
  });

  if (batches.length === 0) {
    return (
      <EmptyState
        icon={<Layers size={28} />}
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder="Search batch, course, trainer…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className={`${SELECT_CLASS} w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All batches</option>
          <option value="running">Running</option>
          <option value="upcoming">Upcoming</option>
          <option value="ended">Ended</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
          No batches match your filters.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((b) => {
            const st = batchStatus(b.startDate, b.endDate, new Date(), b.status);
            return (
              <div
                key={b.id}
                className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-md"
              >
                <button type="button" className="text-left" onClick={() => onOpen(b)}>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{b.name}</p>
                      {showCollege && <p className="truncate text-xs text-slate-500">{b.collegeName}</p>}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                  </div>
                  <p className="truncate text-sm text-slate-700" title={b.course?.title}>
                    {b.course ? b.course.title : <span className="text-slate-400">No course assigned</span>}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="truncate">Trainer: <span className="text-slate-700">{b.trainer?.name ?? '—'}</span></span>
                    <span className="truncate">Mentor: <span className="text-slate-700">{b.mentor?.name ?? '—'}</span></span>
                    <span className="flex items-center gap-1"><Users size={12} /> <span className="text-slate-700">{b.studentCount} students</span></span>
                    <span>{formatDate(b.startDate)} – {formatDate(b.endDate)}</span>
                  </div>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs text-slate-500">
                      <span>Progress</span>
                      <span className="font-medium text-slate-700">{b.progressPercent}%</span>
                    </div>
                    <ProgressBar percent={b.progressPercent} />
                  </div>
                </button>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <Badge tone={PHASE_TONE[b.phase]}>{PHASE_LABEL[b.phase]}</Badge>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => onOpen(b)} className="rounded-md px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50">
                      View details
                    </button>
                    {renderActions?.(b)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
