import { StudentRankingsPanel } from '../../components/mentor/StudentRankingsPanel';

export function RankingsPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-slate-900">Student Rankings</h1>
        <p className="text-sm text-slate-500">
          Inspect full mentee profiles ranked by Builder Score and mark Present / Absent attendance.
        </p>
      </div>
      <StudentRankingsPanel />
    </div>
  );
}
