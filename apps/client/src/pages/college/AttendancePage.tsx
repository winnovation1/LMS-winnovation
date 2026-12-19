import { useState } from 'react';
import { CalendarCheck, ExternalLink } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import { useCollegeAttendanceReport } from '../../features/college/hooks';
import { useCollegeClassActivity, useCollegeStudentAttendance, type ReportFilter } from '../../features/college/api';
import { ReportFilters } from '../../features/college/ReportFilters';

function pctLabel(pct: number | null, online = false): string {
  if (online) return 'N/A (online)';
  return pct === null ? 'Not recorded' : `${pct}%`;
}

export function AttendancePage() {
  const [filter, setFilter] = useState<ReportFilter>({});
  const courses = useCollegeAttendanceReport(filter);
  const students = useCollegeStudentAttendance(filter);
  const activity = useCollegeClassActivity(filter);
  const refreshing = courses.isFetching || students.isFetching || activity.isFetching;
  const report = courses.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance" subtitle="Offline-session attendance. Percent = present / (present + absent); excused sessions are not counted." />

      <Card>
        <h2 className="mb-3 font-semibold text-slate-900">Course-wise</h2>
        <ReportFilters value={filter} onChange={setFilter} refreshing={refreshing} onRefresh={() => { void courses.refetch(); void students.refetch(); void activity.refetch(); }} />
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
        <h2 className="mb-1 font-semibold text-slate-900">Class-by-class attendance and work</h2>
        <p className="mb-3 text-xs text-slate-500">Only records for students and batches in your college are shown.</p>
        <QueryState isLoading={activity.isLoading} error={activity.error} onRetry={() => void activity.refetch()}>
          {(activity.data ?? []).length === 0 ? (
            <EmptyState title="No class activity for these filters" />
          ) : (
            <div className="space-y-3">
              {(activity.data ?? []).map((course) => (
                <section key={course.courseId} className="rounded-xl border border-slate-200 p-3">
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">{course.courseTitle}</h3>
                  {course.sessions.map(({ session, attendance, classWorks }) => (
                    <details key={session.id} className="border-t border-slate-100 py-2">
                      <summary className="cursor-pointer text-sm text-slate-700">
                        {session.title || `Day ${session.dayNumber}`} · {new Date(session.scheduledDate).toLocaleString()}
                        {session.endsAt ? ` – ${new Date(session.endsAt).toLocaleTimeString()}` : ''}
                        {' · '}{attendance.present} present / {attendance.absent} absent / {attendance.excused} excused
                      </summary>
                      <div className="mt-2 space-y-3 pl-3">
                        {session.meetingLink && (
                          <a href={session.meetingLink} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline">
                            Open meeting link
                          </a>
                        )}
                        {session.description && <p className="text-xs text-slate-600">{session.description}</p>}
                        <div>
                          <p className="mb-1 text-xs font-semibold text-slate-600">Attendance records</p>
                          {attendance.records.length === 0 ? (
                            <p className="text-xs text-slate-500">No attendance recorded.</p>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {attendance.records.map((record) => (
                                <div key={record.studentId} className="flex flex-wrap justify-between gap-2 py-1.5 text-xs">
                                  <span>{record.studentName} · {record.studentEmail}</span>
                                  <span className="text-slate-500">{record.status} · {new Date(record.markedAt).toLocaleString()}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        {classWorks.map((work) => (
                          <div key={work.id} className="rounded-lg bg-slate-50 p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-800">{work.title} · max {work.maxScore}</p>
                              {work.attachmentUrl && (
                                <a href={work.attachmentUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                                  Question paper <ExternalLink size={11} />
                                </a>
                              )}
                            </div>
                            {work.dueDate && <p className="text-[11px] text-slate-500">Due {new Date(work.dueDate).toLocaleString()}</p>}
                            {work.instructions && <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{work.instructions}</p>}
                            {work.submissions.length === 0 ? (
                              <p className="mt-1 text-xs text-slate-500">No student submissions.</p>
                            ) : (
                              <div className="mt-2 divide-y divide-white">
                                {work.submissions.map((submission) => (
                                  <div key={submission.id} className="py-2 text-xs">
                                    <div className="flex flex-wrap justify-between gap-2">
                                      <span className="font-medium text-slate-800">{submission.studentName} · {submission.studentEmail}</span>
                                      <span className="text-slate-600">
                                        {submission.status === 'graded' ? `Score ${submission.score ?? 0}/${work.maxScore}` : 'Awaiting review'}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-500">Submitted {new Date(submission.submittedAt).toLocaleString()}</p>
                                    {submission.responseUrl && <a className="text-blue-600 hover:underline" href={submission.responseUrl} target="_blank" rel="noreferrer">Open response</a>}
                                    {submission.notes && <p className="mt-1 whitespace-pre-line text-slate-700">{submission.notes}</p>}
                                    {submission.feedback && <p className="mt-1 text-emerald-800">Feedback: {submission.feedback}</p>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  ))}
                </section>
              ))}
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
