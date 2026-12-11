import { CheckCircle2, AlertTriangle, KeyRound } from 'lucide-react';
import type { CohortMembershipResultDto } from '@forge-loom/shared-types';
import { exportRowsToExcel } from '../../lib/attendanceImport';

export function ImportResultSummary({ result }: { result: CohortMembershipResultDto }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">
        <CheckCircle2 size={16} />
        <span>
          {result.added} added to the batch
          {result.alreadyMembers > 0 && ` · ${result.alreadyMembers} were already members`}
        </span>
      </div>

      {result.created.length > 0 && (
        <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-medium text-blue-900">
              <KeyRound size={15} /> {result.created.length} new student account(s) created
            </p>
            <button
              type="button"
              className="text-xs font-medium text-blue-700 hover:underline"
              onClick={() =>
                void exportRowsToExcel(
                  result.created.map((c) => ({ name: c.name, email: c.email, temporaryPassword: c.temporaryPassword })),
                  'New accounts',
                  'new-student-accounts.xlsx'
                )
              }
            >
              Download logins
            </button>
          </div>
          <p className="mb-2 text-xs text-blue-800">
            Share these temporary passwords with the students — they are shown only once.
          </p>
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
            {result.created.map((c) => (
              <li key={c.email} className="flex justify-between gap-2 rounded bg-white px-2 py-1">
                <span className="truncate">{c.name} · {c.email}</span>
                <code className="shrink-0 font-mono text-slate-700">{c.temporaryPassword}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(result.notFound.length > 0 || result.invalid.length > 0) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
          <p className="mb-1 flex items-center gap-2 font-medium">
            <AlertTriangle size={15} /> {result.notFound.length + result.invalid.length} row(s) not added
          </p>
          <ul className="max-h-32 space-y-0.5 overflow-y-auto text-xs">
            {result.notFound.map((email) => (
              <li key={email}>{email} — no student account (turn on “create accounts” to add)</li>
            ))}
            {result.invalid.map((row) => (
              <li key={`${row.row}-${row.value}`}>
                {row.row > 0 ? `Row ${row.row}: ` : ''}{row.value || '(empty)'} — {row.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
