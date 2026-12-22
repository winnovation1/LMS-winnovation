import { useState } from 'react';
import { Award, ExternalLink } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { useCollegeCertificates, useCollegeProgress, type ReportFilter } from '../../features/college/api';
import { ReportFilters } from '../../features/college/ReportFilters';
import { formatDate } from '../../features/batches/format';

export function CertificatesPage() {
  const [filter, setFilter] = useState<ReportFilter>({});
  const certs = useCollegeCertificates(filter);
  const progress = useCollegeProgress(filter);
  const eligible = (progress.data ?? []).filter((r) => r.isComplete && !r.certificateIssued);

  return (
    <div className="space-y-6">
      <PageHeader title="Certificates" subtitle="Certificates issued to your students. Trainers and course admins issue them; anyone can verify one with its public link." />
      <Card>
        <ReportFilters value={filter} onChange={setFilter} />
        <QueryState isLoading={certs.isLoading} error={certs.error} onRetry={() => void certs.refetch()}>
          {(certs.data ?? []).length === 0 ? (
            <EmptyState icon={<Award size={26} />} title="No certificates issued yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                  <tr><th className="py-2 pr-3">Student</th><th className="px-3 py-2">Course</th><th className="px-3 py-2">Issued</th><th className="py-2 pl-3 text-right">Verify</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(certs.data ?? []).map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3"><p className="font-medium text-slate-800">{c.studentName}</p><p className="text-xs text-slate-500">{c.studentEmail}</p></td>
                      <td className="px-3 py-2.5 text-slate-700">{c.courseTitle}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">{formatDate(c.issuedAt)}</td>
                      <td className="py-2.5 pl-3 text-right"><a href={c.verifyPath} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">Verify <ExternalLink size={11} /></a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </Card>
      <Card>
        <h2 className="mb-1 font-semibold text-slate-900">Completed, awaiting certificate</h2>
        <p className="mb-3 text-xs text-slate-500">These students met the completion rule; their trainer or course admin can issue the certificate.</p>
        <QueryState isLoading={progress.isLoading} error={progress.error} onRetry={() => void progress.refetch()}>
          {eligible.length === 0 ? (
            <p className="text-sm text-slate-500">Nobody is waiting for a certificate.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {eligible.map((r) => (
                <div key={`${r.courseId}-${r.studentId}`} className="flex justify-between gap-2 py-2 text-sm">
                  <span className="text-slate-800">{r.name}</span>
                  <span className="text-xs text-slate-500">{r.courseTitle}</span>
                </div>
              ))}
            </div>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
