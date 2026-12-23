import { useMemo, useState } from 'react';
import { ArrowLeft, TrendingUp } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StatCard } from '../../components/ui/StatCard';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import { useBatches } from '../../features/batches/api';
import {
  useCollegeCourses,
  useCollegeProgress,
  type ReportFilter,
} from '../../features/college/api';
import { ReportFilters } from '../../features/college/ReportFilters';
import { progressExportRows } from '../../features/college/reportExports';

function attendanceLabel(value: number | null): string {
  return value === null ? 'Not recorded' : `${value}%`;
}

export function ProgressPage() {
  const [filter, setFilter] = useState<ReportFilter>({});
  const [exportError, setExportError] = useState<string | null>(null);
  const selected = Boolean(filter.courseId || filter.batchId);
  const coursesQuery = useCollegeCourses();
  const batchesQuery = useBatches();
  const progressQuery = useCollegeProgress(filter, selected);
  const rows = progressQuery.data ?? [];
  const stats = useMemo(() => {
    const complete = rows.filter((row) => row.isComplete).length;
    const average = rows.length
      ? Math.round(rows.reduce((sum, row) => sum + row.progressPercent, 0) / rows.length)
      : 0;
    return { complete, average, certified: rows.filter((row) => row.certificateIssued).length };
  }, [rows]);

  async function downloadProgress() {
    if (!selected || rows.length === 0) return;
    setExportError(null);
    try {
      await exportRowsToExcel(progressExportRows(rows), 'Progress', 'college-progress-report.xlsx');
    } catch {
      setExportError('Could not create the progress Excel file. Please try again.');
    }
  }

  function chooseCourse(courseId: string) {
    setFilter({ courseId });
    setExportError(null);
  }

  function chooseBatch(batchId: string, courseId?: string) {
    setFilter({ batchId, ...(courseId ? { courseId } : {}) });
    setExportError(null);
  }

  const selectedCourse = (coursesQuery.data ?? []).find((course) => course.courseId === filter.courseId);
  const selectedBatch = (batchesQuery.data ?? []).find((batch) => batch.id === filter.batchId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Progress Reports"
        subtitle="Course completion, attendance, assignments and assessments from saved LMS records."
        actions={
          selected ? (
            <div className="flex flex-col items-end gap-1">
              <Button variant="primary" disabled={!rows.length} onClick={() => void downloadProgress()}>
                Download Progress Report Excel
              </Button>
              {exportError && <p role="alert" className="text-sm text-red-600">{exportError}</p>}
            </div>
          ) : undefined
        }
      />

      {!selected ? (
        <div className="space-y-6">
          <Card>
            <h2 className="mb-1 font-semibold text-slate-900">Courses</h2>
            <p className="mb-4 text-xs text-slate-500">
              Choose a course to review enrolled students and their detailed progress.
            </p>
            <QueryState
              isLoading={coursesQuery.isLoading}
              error={coursesQuery.error}
              onRetry={() => void coursesQuery.refetch()}
            >
              {(coursesQuery.data ?? []).length === 0 ? (
                <EmptyState icon={<TrendingUp size={24} />} title="No courses to report on" />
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
                          <p className="font-semibold text-slate-800">{course.completed}</p>completed
                        </div>
                        <div className="rounded-lg bg-slate-50 p-2">
                          <p className="font-semibold text-slate-800">
                            {course.studentsEnrolled ? `${course.averageProgress}%` : 'No data'}
                          </p>
                          average progress
                        </div>
                        <div className="rounded-lg bg-slate-50 p-2">
                          <p className="font-semibold text-slate-800">{course.totalClassesHeld}</p>classes held
                        </div>
                      </div>
                      {course.studentsEnrolled > 0 && (
                        <div className="mb-3 max-w-sm">
                          <ProgressBar percent={course.averageProgress} colorClassName="bg-blue-600" />
                        </div>
                      )}
                      <Button variant="primary" onClick={() => chooseCourse(course.courseId)}>
                        View Course Progress
                      </Button>
                    </article>
                  ))}
                </div>
              )}
            </QueryState>
          </Card>

          <Card>
            <h2 className="mb-1 font-semibold text-slate-900">Batches</h2>
            <p className="mb-4 text-xs text-slate-500">
              Batch progress and performance summaries include only students and memberships in your college.
            </p>
            <QueryState
              isLoading={batchesQuery.isLoading}
              error={batchesQuery.error}
              onRetry={() => void batchesQuery.refetch()}
            >
              {(batchesQuery.data ?? []).length === 0 ? (
                <EmptyState title="No batches to report on" />
              ) : (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {(batchesQuery.data ?? []).map((batch) => (
                    <article key={batch.id} className="rounded-xl border border-slate-200 p-4">
                      <h3 className="font-semibold text-slate-900">{batch.name}</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {batch.description || 'No batch description available.'}
                      </p>
                      <div className="my-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        <div className="rounded-lg bg-slate-50 p-2">
                          <p className="font-semibold text-slate-800">{batch.studentCount}</p>students
                        </div>
                        <div className="rounded-lg bg-slate-50 p-2">
                          <p className="font-semibold text-slate-800">
                            {batch.studentCount ? `${batch.progressPercent}%` : 'No data'}
                          </p>
                          average progress
                        </div>
                        <div className="rounded-lg bg-slate-50 p-2">
                          <p className="font-semibold text-slate-800">{batch.course?.title ?? '—'}</p>course
                        </div>
                        <div className="rounded-lg bg-slate-50 p-2">
                          <p className="truncate font-semibold text-slate-800">{batch.mentor?.name ?? '—'}</p>mentor
                        </div>
                      </div>
                      {batch.studentCount > 0 && (
                        <div className="mb-3 max-w-sm">
                          <ProgressBar percent={batch.progressPercent} colorClassName="bg-violet-600" />
                        </div>
                      )}
                      <Button
                        variant="primary"
                        onClick={() => chooseBatch(batch.id, batch.course?.id)}
                      >
                        View Batch Progress
                      </Button>
                    </article>
                  ))}
                </div>
              )}
            </QueryState>
          </Card>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-slate-900">
                {selectedBatch?.name ?? selectedCourse?.title ?? 'Filtered progress'}
              </h2>
              {selectedBatch?.description && <p className="text-xs text-slate-500">{selectedBatch.description}</p>}
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                setFilter({});
                setExportError(null);
              }}
            >
              <ArrowLeft size={15} /> Back to courses and batches
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard
              icon={TrendingUp}
              label="Average progress"
              value={progressQuery.isLoading ? 'Loading' : rows.length ? `${stats.average}%` : '—'}
            />
            <StatCard
              icon={TrendingUp}
              iconClassName="bg-emerald-50 text-emerald-600"
              label="Completed enrollments"
              value={rows.length ? `${stats.complete} / ${rows.length}` : progressQuery.isLoading ? 'Loading' : '—'}
            />
            <StatCard
              icon={TrendingUp}
              iconClassName="bg-violet-50 text-violet-600"
              label="Certificates issued"
              value={rows.length ? String(stats.certified) : progressQuery.isLoading ? 'Loading' : '—'}
            />
          </div>
          <Card>
            <ReportFilters
              value={filter}
              onChange={(next) => {
                setFilter(next);
                setExportError(null);
              }}
              onRefresh={() => void progressQuery.refetch()}
              refreshing={progressQuery.isFetching}
            />
            <QueryState
              isLoading={progressQuery.isLoading}
              error={progressQuery.error}
              onRetry={() => void progressQuery.refetch()}
            >
              {rows.length === 0 ? (
                <EmptyState title="No enrolled students for these filters" />
              ) : (
                <div className="max-h-[650px] overflow-auto">
                  <table className="w-full min-w-[1450px] text-sm">
                    <thead className="sticky top-0 bg-white text-left text-xs font-semibold text-slate-500">
                      <tr className="border-b border-slate-100">
                        <th className="py-2 pr-3">Student</th>
                        <th className="px-3 py-2">Course / batch</th>
                        <th className="px-3 py-2">Trainer / mentor</th>
                        <th className="px-3 py-2">Lessons / classes</th>
                        <th className="px-3 py-2">Assignments</th>
                        <th className="px-3 py-2">Assessments</th>
                        <th className="px-3 py-2">Attendance</th>
                        <th className="px-3 py-2">Completion</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row) => (
                        <tr key={`${row.courseId}-${row.studentId}`}>
                          <td className="py-2 pr-3">
                            <p className="font-medium text-slate-800">{row.name}</p>
                            <p className="text-xs text-slate-500">{row.email}</p>
                            <p className="text-[11px] text-slate-400">
                              Enrolled {new Date(row.enrolledAt).toLocaleDateString()}
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            <p className="text-slate-700">{row.courseTitle}</p>
                            <p className="text-xs text-slate-500">{row.batchNames.join(', ') || 'No batch'}</p>
                          </td>
                          <td className="px-3 py-2 text-xs">
                            <p>Trainer: {row.trainerName ?? 'Not assigned'}</p>
                            <p className="text-slate-500">Mentor: {row.mentorName ?? 'Not assigned'}</p>
                          </td>
                          <td className="px-3 py-2">
                            {row.modulesCompleted}/{row.modulesTotal}
                            <p className="text-xs text-slate-500">
                              {row.deliveryMode === 'offline' ? 'classes' : 'lessons'}
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            {row.assignmentsSubmitted} submitted
                            <p className="text-xs text-slate-500">{row.assignmentsPending} pending</p>
                          </td>
                          <td className="px-3 py-2">
                            {row.assessmentsSubmitted}/{row.assessmentsTotal} submitted
                            <p className="text-xs text-slate-500">
                              Average {row.averageAssessmentPercent === null ? 'not available' : `${row.averageAssessmentPercent}%`}
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            <p>{attendanceLabel(row.attendancePercent)}</p>
                            <p className="text-xs text-slate-500">
                              {row.attendancePresent} present · {row.attendanceAbsent} absent · {row.attendanceExcused} excused
                            </p>
                          </td>
                          <td className="w-44 px-3 py-2">
                            <div className="mb-1 text-xs text-slate-600">{row.progressPercent}%</div>
                            <ProgressBar
                              percent={row.progressPercent}
                              colorClassName={row.isComplete ? 'bg-emerald-500' : 'bg-blue-600'}
                            />
                            <Badge tone={row.isComplete ? 'green' : 'slate'}>
                              {row.isComplete ? 'Complete' : 'In progress'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </QueryState>
          </Card>
        </>
      )}
    </div>
  );
}
