import { useMemo, useState } from 'react';
import { CalendarCheck, ExternalLink, Search } from 'lucide-react';
import type { CollegeAttendanceStatus } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import { attendanceDetailExportRows } from '../../features/college/reportExports';
import {
  useCollegeClassActivity,
  useCollegeCourseAttendanceDetails,
  useCollegeCourses,
  type ReportFilter,
} from '../../features/college/api';
import { ReportFilters } from '../../features/college/ReportFilters';

function statusLabel(status: CollegeAttendanceStatus): string {
  switch (status) {
    case 'present':
      return 'Present';
    case 'absent':
      return 'Absent';
    case 'excused':
      return 'Excused';
    default:
      return 'Not Marked';
  }
}

function statusClass(status: CollegeAttendanceStatus): string {
  switch (status) {
    case 'present':
      return 'bg-emerald-50 text-emerald-700';
    case 'absent':
      return 'bg-red-50 text-red-700';
    case 'excused':
      return 'bg-amber-50 text-amber-700';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}

function percentageLabel(value: number | null): string {
  return value === null ? 'Not recorded' : `${value}%`;
}

export function AttendancePage() {
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | undefined>();
  const [studentSearch, setStudentSearch] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const coursesQuery = useCollegeCourses();
  const reportQuery = useCollegeCourseAttendanceDetails(selectedCourseId, { batchId });
  const activityQuery = useCollegeClassActivity(
    { courseId: selectedCourseId ?? undefined, batchId },
    Boolean(selectedCourseId)
  );
  const report = reportQuery.data;
  const search = studentSearch.trim().toLocaleLowerCase();
  const students = useMemo(
    () =>
      (report?.students ?? []).filter(
        (student) =>
          !search ||
          student.name.toLocaleLowerCase().includes(search) ||
          student.email.toLocaleLowerCase().includes(search)
      ),
    [report?.students, search]
  );

  function selectCourse(courseId: string) {
    setSelectedCourseId(courseId);
    setBatchId(undefined);
    setStudentSearch('');
    setExportError(null);
  }

  function updateDetailFilter(next: ReportFilter) {
    if (next.courseId !== selectedCourseId) {
      setSelectedCourseId(next.courseId ?? null);
      setStudentSearch('');
    }
    setBatchId(next.batchId);
    setExportError(null);
  }

  async function downloadAttendance() {
    if (!report || report.sessions.length === 0 || report.students.length === 0) return;
    setExportError(null);
    const slug = report.course.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    try {
      await exportRowsToExcel(
        attendanceDetailExportRows(report),
        'Attendance',
        `attendance-${slug || 'course'}.xlsx`
      );
    } catch {
      setExportError('Could not create the attendance Excel file. Please try again.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        subtitle="Select a course to review persisted attendance from completed class sessions."
      />

      {!selectedCourseId ? (
        <Card>
          <h2 className="mb-1 font-semibold text-slate-900">Courses</h2>
          <p className="mb-4 text-xs text-slate-500">
            Only courses with active or completed enrollments from your college are shown.
          </p>
          <QueryState
            isLoading={coursesQuery.isLoading}
            error={coursesQuery.error}
            onRetry={() => void coursesQuery.refetch()}
          >
            {(coursesQuery.data ?? []).length === 0 ? (
              <EmptyState
                icon={<CalendarCheck size={24} />}
                title="No courses to report on"
                description="Courses appear here when students from your college have active or completed enrollments."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {(coursesQuery.data ?? []).map((course) => (
                  <article key={course.courseId} className="rounded-xl border border-slate-200 p-4">
                    <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-slate-900">{course.title}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {course.description || 'No course description available.'}
                        </p>
                      </div>
                      <Badge tone={course.status === 'published' ? 'green' : 'slate'}>{course.status}</Badge>
                    </div>
                    <div className="mb-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="font-semibold text-slate-800">{course.studentsEnrolled}</p>enrolled
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="font-semibold text-slate-800">{course.totalClassesHeld}</p>classes held
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="font-semibold text-slate-800">{course.durationDays}</p>course days
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="font-semibold text-slate-800">{course.durationHours}</p>hours
                      </div>
                    </div>
                    <Button variant="primary" onClick={() => selectCourse(course.courseId)}>
                      View Attendance
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </QueryState>
        </Card>
      ) : (
        <QueryState
          isLoading={reportQuery.isLoading}
          error={reportQuery.error}
          onRetry={() => void reportQuery.refetch()}
        >
          {report && (
            <>
              <Card>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">{report.course.title}</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {report.course.description || 'No course description available.'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {report.course.durationDays} days · {report.course.durationHours} hours · {report.course.status}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSelectedCourseId(null);
                      setBatchId(undefined);
                      setStudentSearch('');
                      setExportError(null);
                    }}
                  >
                    Back to Courses
                  </Button>
                </div>
                <ReportFilters
                  value={{ courseId: selectedCourseId ?? undefined, batchId }}
                  onChange={updateDetailFilter}
                  onRefresh={() => {
                    void reportQuery.refetch();
                    void activityQuery.refetch();
                  }}
                  refreshing={reportQuery.isFetching || activityQuery.isFetching}
                />
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                  {[
                    ['Enrolled students', report.studentsEnrolled],
                    ['Classes held', report.sessions.length],
                    ['Present records', report.present],
                    ['Absent records', report.absent],
                    ['Excused records', report.excused],
                    ['Not marked', report.notMarked],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                      <p className="text-xs text-slate-500">{label}</p>
                      <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 max-w-sm">
                  <div className="mb-1 flex justify-between text-xs text-slate-600">
                    <span>Overall attendance (present / present + absent)</span>
                    <span>{percentageLabel(report.attendancePercent)}</span>
                  </div>
                  {report.attendancePercent !== null && (
                    <ProgressBar percent={report.attendancePercent} colorClassName="bg-emerald-500" />
                  )}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button
                    variant="primary"
                    disabled={report.sessions.length === 0 || report.students.length === 0}
                    onClick={() => void downloadAttendance()}
                  >
                    Download Attendance Excel
                  </Button>
                  {report.sessions.length === 0 && (
                    <span className="text-xs text-slate-500">
                      Excel is unavailable until a class has been held.
                    </span>
                  )}
                  {exportError && <p role="alert" className="text-sm text-red-600">{exportError}</p>}
                </div>
              </Card>

              {report.sessions.length === 0 ? (
                <Card>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
                    <h3 className="font-semibold">No classes held yet</h3>
                    <p className="mt-1 text-sm">
                      No attendance records are available because no classes have been conducted for this course yet.
                    </p>
                    <p className="mt-2 text-xs">Enrolled students: {report.studentsEnrolled}</p>
                  </div>
                </Card>
              ) : (
                <Card>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-slate-900">Day-wise attendance</h3>
                      <p className="text-xs text-slate-500">
                        Each column is a completed session. Unrecorded marks are shown as Not Marked, not Absent.
                      </p>
                    </div>
                    <div className="relative w-full sm:max-w-xs">
                      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <Input
                        className="pl-9"
                        placeholder="Search students"
                        value={studentSearch}
                        onChange={(event) => setStudentSearch(event.target.value)}
                      />
                    </div>
                  </div>
                  {students.length === 0 ? (
                    <EmptyState title="No students match this search" />
                  ) : (
                    <div className="max-h-[650px] overflow-auto">
                      <table className="w-full min-w-max text-sm">
                        <thead className="sticky top-0 z-10 bg-white text-left text-xs font-semibold text-slate-500">
                          <tr className="border-b border-slate-200">
                            <th className="sticky left-0 z-20 min-w-56 bg-white py-2 pr-3">Student</th>
                            {report.sessions.map((session) => (
                              <th key={session.id} className="min-w-36 px-3 py-2 text-center">
                                <span className="block">
                                  {new Date(session.scheduledDate).toLocaleDateString()}
                                </span>
                                <span className="mt-1 block font-normal text-slate-600">
                                  {session.title || `Day ${session.dayNumber}`}
                                </span>
                              </th>
                            ))}
                            <th className="min-w-20 px-3 py-2">Present</th>
                            <th className="min-w-20 px-3 py-2">Absent</th>
                            <th className="min-w-20 px-3 py-2">Excused</th>
                            <th className="min-w-24 px-3 py-2">Not Marked</th>
                            <th className="min-w-28 px-3 py-2">Attendance %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {students.map((student) => (
                            <tr key={student.studentId}>
                              <td className="sticky left-0 bg-white py-2 pr-3">
                                <p className="font-medium text-slate-800">{student.name}</p>
                                <p className="text-xs text-slate-500">{student.email}</p>
                              </td>
                              {report.sessions.map((session) => {
                                const status = student.attendanceBySession[session.id] ?? 'not_marked';
                                return (
                                  <td key={session.id} className="px-3 py-2 text-center">
                                    <span className={`inline-flex rounded-full px-2 py-1 text-xs ${statusClass(status)}`}>
                                      {statusLabel(status)}
                                    </span>
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2">{student.present}</td>
                              <td className="px-3 py-2">{student.absent}</td>
                              <td className="px-3 py-2">{student.excused}</td>
                              <td className="px-3 py-2">{student.notMarked}</td>
                              <td className="px-3 py-2">{percentageLabel(student.attendancePercent)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              )}

              {report.sessions.length > 0 && (
                <Card>
                  <h3 className="mb-1 font-semibold text-slate-900">Class work and submissions</h3>
                  <p className="mb-3 text-xs text-slate-500">
                    Activity is limited to completed sessions and enrolled students in your college.
                  </p>
                  <QueryState
                    isLoading={activityQuery.isLoading}
                    error={activityQuery.error}
                    onRetry={() => void activityQuery.refetch()}
                  >
                    {(activityQuery.data ?? []).flatMap((course) =>
                      course.sessions.map(({ session, classWorks }) => (
                        <details key={session.id} className="border-t border-slate-100 py-2">
                          <summary className="cursor-pointer text-sm text-slate-700">
                            {session.title || `Day ${session.dayNumber}`} ·{' '}
                            {new Date(session.scheduledDate).toLocaleString()}
                          </summary>
                          <div className="space-y-2 pl-3 pt-2">
                            {session.description && <p className="text-xs text-slate-600">{session.description}</p>}
                            {session.meetingLink && (
                              <a
                                href={session.meetingLink}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-blue-600 hover:underline"
                              >
                                Open meeting link <ExternalLink size={11} className="inline" />
                              </a>
                            )}
                            {classWorks.map((work) => (
                              <div key={work.id} className="rounded-lg bg-slate-50 p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-sm font-medium">
                                    {work.title} · max {work.maxScore}
                                  </p>
                                  {work.attachmentUrl && (
                                    <a
                                      href={work.attachmentUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                                    >
                                      Supporting material <ExternalLink size={11} />
                                    </a>
                                  )}
                                </div>
                                {work.dueDate && (
                                  <p className="text-xs text-slate-500">Due {new Date(work.dueDate).toLocaleString()}</p>
                                )}
                                {work.instructions && (
                                  <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{work.instructions}</p>
                                )}
                                {work.submissions.length === 0 ? (
                                  <p className="mt-1 text-xs text-slate-500">No student submissions.</p>
                                ) : (
                                  <ul className="mt-2 space-y-1 text-xs">
                                    {work.submissions.map((submission) => (
                                      <li key={submission.id}>
                                        <div className="flex flex-wrap justify-between gap-2">
                                          <span>
                                            {submission.studentName} · {submission.studentEmail}
                                          </span>
                                          <span>
                                            {submission.status === 'graded'
                                              ? `Score ${submission.score ?? 0}/${work.maxScore}`
                                              : 'Awaiting review'}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500">
                                          Submitted {new Date(submission.submittedAt).toLocaleString()}
                                        </p>
                                        {submission.responseUrl && (
                                          <a
                                            href={submission.responseUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-blue-600 hover:underline"
                                          >
                                            Open response
                                          </a>
                                        )}
                                        {submission.notes && <p className="whitespace-pre-line">{submission.notes}</p>}
                                        {submission.feedback && (
                                          <p className="text-emerald-800">Feedback: {submission.feedback}</p>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            ))}
                          </div>
                        </details>
                      ))
                    )}
                  </QueryState>
                </Card>
              )}
            </>
          )}
        </QueryState>
      )}
    </div>
  );
}
