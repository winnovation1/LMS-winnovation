import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import { useCollegeAttendanceReport } from '../../features/college/hooks';
import { useCollegeStudentAttendance, type ReportFilter } from '../../features/college/api';
import { ReportFilters } from '../../features/college/ReportFilters';

function pctLabel(pct: number | null, online = false): string {
  if (online) return 'N/A (online)';
  return pct === null ? 'Not recorded' : `${pct}%`;
}

export function AttendancePage() {
  const courses = useCollegeAttendanceReport();
  const [filter, setFilter] = useState<ReportFilter>({});
  const students = useCollegeStudentAttendance(filter);
  const refreshing = courses.isFetching || students.isFetching;

  const report = (courses.data ?? []).filter((c) => !filter.courseId || c.courseId === filter.courseId);

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance" subtitle="Offline-session attendance. Percent = present / (present + absent); excused sessions are not counted." />

      <Card>
        <h2 className="mb-3 font-semibold text-slate-900">Course-wise</h2>
        <ReportFilters value={filter} onChange={setFilter} refreshing={refreshing} onRefresh={() => { void courses.refetch(); void students.refetch(); }} />
        <QueryState isLoading={courses.isLoading} error={courses.error} onRetry={() => void courses.refetch()}>
          {report.length === 0 ? (
            <EmptyState icon={<CalendarCheck size={24} />} title="No enrollments to report on" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                  <tr><th className="py-2 pr-3">Course</th><th className="px-3 py-2">Students</th><th className="px-3 py-2">Present</th><th className="px-3 py-2">Absent</th><th className="px-3 py-2">Excused</th><th className="px-3 py-2">Attendance</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.map((c) => {
                    const online = c.deliveryMode === 'online';
                    return (
                      <tr key={c.courseId}>
                        <td className="py-2.5 pr-3"><p className="font-medium text-slate-800">{c.courseTitle}</p><Badge tone={online ? 'blue' : 'purple'}>{c.deliveryMode}</Badge></td>
                        <td className="px-3 py-2.5">{c.studentsEnrolled}</td>
                        <td className="px-3 py-2.5">{online ? '—' : c.present}</td>
                        <td className="px-3 py-2.5">{online ? '—' : c.absent}</td>
                        <td className="px-3 py-2.5">{online ? '—' : c.excused}</td>
                        <td className="w-44 px-3 py-2.5">
                          <div className="mb-1 text-xs text-slate-600">{pctLabel(c.attendancePercentage, online)}</div>
                          {c.attendancePercentage !== null && !online && <ProgressBar percent={c.attendancePercentage} colorClassName="bg-emerald-500" />}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Student-wise (offline courses)</h2>
          <Button
            variant="secondary"
            disabled={!students.data?.length}
            onClick={() =>
              void exportRowsToExcel(
                (students.data ?? []).map((r) => ({ name: r.name, email: r.email, course: r.courseTitle, present: r.present, absent: r.absent, excused: r.excused, sessionsHeld: r.sessionsHeld, attendance: pctLabel(r.attendancePercent) })),
                'Attendance',
                'college-attendance.xlsx'
              )
            }
          >
            Export Excel
          </Button>
        </div>
        <QueryState isLoading={students.isLoading} error={students.error} onRetry={() => void students.refetch()}>
          {(students.data ?? []).length === 0 ? (
            <EmptyState title="No offline-course students for these filters" description="Online courses track lesson progress instead — see Progress Reports." />
          ) : (
            <div className="max-h-[520px] overflow-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="sticky top-0 border-b border-slate-100 bg-white text-left text-xs font-semibold text-slate-500">
                  <tr><th className="py-2 pr-3">Student</th><th className="px-3 py-2">Course</th><th className="px-3 py-2">P / A / E</th><th className="px-3 py-2">Held</th><th className="px-3 py-2">Attendance</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(students.data ?? []).map((r) => (
                    <tr key={`${r.courseId}-${r.studentId}`}>
                      <td className="py-2 pr-3"><p className="font-medium text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.email}</p></td>
                      <td className="px-3 py-2 text-slate-600">{r.courseTitle}</td>
                      <td className="px-3 py-2 text-xs">{r.present} / {r.absent} / {r.excused}</td>
                      <td className="px-3 py-2 text-xs">{r.sessionsHeld}</td>
                      <td className="px-3 py-2">
                        {r.attendancePercent === null ? <span className="text-xs text-slate-400">Not recorded</span> : <Badge tone={r.attendancePercent >= 75 ? 'green' : r.attendancePercent >= 50 ? 'amber' : 'red'}>{r.attendancePercent}%</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
