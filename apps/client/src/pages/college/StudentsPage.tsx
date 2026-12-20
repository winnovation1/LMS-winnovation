import { useEffect, useState } from 'react';
import { ExternalLink, GraduationCap, Search, X } from 'lucide-react';
import type { CollegeStudentRowDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import { useCollegeStudentsPage, type ReportFilter } from '../../features/college/api';
import { ReportFilters } from '../../features/college/ReportFilters';
import { formatDate } from '../../features/batches/format';

const PAGE_SIZE = 20;

export function StudentsPage() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ReportFilter>({});
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<CollegeStudentRowDto | null>(null);

  // Debounce the search box.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const query = useCollegeStudentsPage({ ...filter, q: q || undefined, page, pageSize: PAGE_SIZE });
  const data = query.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <PageHeader
        title="Students"
        subtitle="Your college's students with their mentor, batches, progress and attendance."
        actions={
          <Button
            variant="secondary"
            disabled={!data?.students.length}
            onClick={() =>
              void exportRowsToExcel(
                (data?.students ?? []).map((s) => ({
                  name: s.name,
                  email: s.email,
                  mentor: s.mentorName ?? '',
                  batches: s.batches.map((b) => b.name).join(', '),
                  courses: s.courses.map((c) => `${c.title} (${c.progressPercent}%)`).join(', '),
                  builderScore: s.builderScore,
                })),
                'Students',
                'college-students.xlsx'
              )
            }
          >
            Export page
          </Button>
        }
      />
      <Card>
        <ReportFilters value={filter} onChange={(f) => { setFilter(f); setPage(1); }}>
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </ReportFilters>

        <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
          {!data || data.students.length === 0 ? (
            <EmptyState icon={<GraduationCap size={26} />} title="No students found" description={q || filter.courseId || filter.batchId ? 'Try clearing the search or filters.' : undefined} />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Student</th>
                      <th className="px-3 py-2">Mentor</th>
                      <th className="px-3 py-2">Batches</th>
                      <th className="px-3 py-2">Courses</th>
                      <th className="px-3 py-2">Avg progress</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.students.map((s) => {
                      const avg = s.courses.length ? Math.round(s.courses.reduce((a, c) => a + c.progressPercent, 0) / s.courses.length) : 0;
                      return (
                        <tr key={s.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSelected(s)}>
                          <td className="py-2.5 pr-3">
                            <p className="font-medium text-blue-700">{s.name}</p>
                            <p className="text-xs text-slate-500">{s.email}</p>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{s.mentorName ?? '—'}</td>
                          <td className="px-3 py-2.5 text-xs text-slate-600">{s.batches.map((b) => b.name).join(', ') || '—'}</td>
                          <td className="px-3 py-2.5 text-slate-700">{s.courses.length}</td>
                          <td className="w-36 px-3 py-2.5">
                            {s.courses.length ? (<><div className="mb-1 text-xs text-slate-500">{avg}%</div><ProgressBar percent={avg} /></>) : <span className="text-xs text-slate-400">No courses</span>}
                          </td>
                          <td className="px-3 py-2.5"><Badge tone={s.status === 'active' ? 'green' : s.status === 'suspended' ? 'red' : 'amber'}>{s.status === 'pending_verification' ? 'pending' : s.status}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                <span>{data.total} student(s) · page {page} of {pages}</span>
                <div className="flex gap-2">
                  <Button variant="secondary" className="!px-3 !py-1 text-xs" disabled={page <= 1 || query.isFetching} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                  <Button variant="secondary" className="!px-3 !py-1 text-xs" disabled={page >= pages || query.isFetching} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            </>
          )}
        </QueryState>
      </Card>

      <StudentProfileModal student={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function StudentProfileModal({ student, onClose }: { student: CollegeStudentRowDto | null; onClose: () => void }) {
  return (
    <Modal open={Boolean(student)} onClose={onClose} size="xl">
      {student && (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{student.name}</h2>
              <p className="text-sm text-slate-500">{student.email}{student.domain ? ` · ${student.domain}` : ''}</p>
            </div>
            <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><X size={18} /></button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Info label="Mentor" value={student.mentorName ?? 'Not assigned'} />
            <Info label="Builder score" value={String(student.builderScore)} />
            <Info label="Certificates" value={String(student.certificatesIssued)} />
            <Info label="Last login" value={student.lastLoginAt ? formatDate(student.lastLoginAt) : 'Never'} />
          </div>
          {student.skills.length > 0 && (
            <div className="flex flex-wrap gap-1.5">{student.skills.map((s) => <span key={s} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{s}</span>)}</div>
          )}
          {student.linkedIn && (
            <a href={student.linkedIn} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline">LinkedIn <ExternalLink size={12} /></a>
          )}
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-800">Batches</h3>
            <p className="text-sm text-slate-600">{student.batches.map((b) => b.name).join(', ') || 'Not in a batch'}</p>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-800">Courses</h3>
            {student.courses.length === 0 ? (
              <p className="text-sm text-slate-500">Not enrolled in any course.</p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                {student.courses.map((c) => (
                  <div key={c.courseId} className="grid grid-cols-1 gap-2 px-3 py-2.5 sm:grid-cols-[1fr_160px_120px] sm:items-center">
                    <div>
                      <p className="text-sm font-medium text-slate-800">{c.title}</p>
                      <p className="text-xs text-slate-500">{c.deliveryMode} · {c.modulesCompleted}/{c.modulesTotal} lessons</p>
                    </div>
                    <div><div className="mb-1 text-xs text-slate-500">{c.progressPercent}%</div><ProgressBar percent={c.progressPercent} colorClassName={c.isComplete ? 'bg-emerald-500' : 'bg-blue-600'} /></div>
                    <p className="text-xs text-slate-600">Attendance: {c.deliveryMode === 'online' ? 'N/A (online)' : c.attendancePercent === null ? 'Not recorded' : `${c.attendancePercent}%`}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="truncate font-medium text-slate-800">{value}</p>
    </div>
  );
}
