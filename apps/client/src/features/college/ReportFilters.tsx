import { RefreshCw } from 'lucide-react';
import { SELECT_CLASS } from '../../components/ui/PageHeader';
import { useBatches } from '../batches/api';
import { useCollegeCourses, type ReportFilter } from './api';

/** Course + batch filters shared by the college report pages. */
export function ReportFilters({
  value,
  onChange,
  onRefresh,
  refreshing,
  children,
}: {
  value: ReportFilter;
  onChange: (next: ReportFilter) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  children?: React.ReactNode;
}) {
  const { data: courses = [] } = useCollegeCourses();
  const { data: batches = [] } = useBatches();
  const visibleBatches = value.courseId ? batches.filter((b) => b.course?.id === value.courseId) : batches;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {children}
      <select
        className={`${SELECT_CLASS} w-auto`}
        value={value.courseId ?? ''}
        onChange={(e) => onChange({ courseId: e.target.value || undefined, batchId: undefined })}
      >
        <option value="">All courses</option>
        {courses.map((c) => (
          <option key={c.courseId} value={c.courseId}>{c.title}</option>
        ))}
      </select>
      <select
        className={`${SELECT_CLASS} w-auto`}
        value={value.batchId ?? ''}
        onChange={(e) => onChange({ ...value, batchId: e.target.value || undefined })}
      >
        <option value="">All batches</option>
        {visibleBatches.map((b) => (
          <option key={b.id} value={b.id}>{b.name}</option>
        ))}
      </select>
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      )}
    </div>
  );
}
