import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarDays, ClipboardCheck, FolderOpen, Layers, UserRound, Users } from 'lucide-react';
import type { CohortDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState, LoadError, PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useBatches, useClassResources, useMyAssessments, useMyClassroom } from '../../features/batches/api';
import { batchStatus, formatDate, PHASE_LABEL, PHASE_TONE } from '../../features/batches/format';
import { errorText } from '../../features/batches/errorText';
import { StudentCourseActivity } from '../../features/sessions/StudentCourseActivity';

/** Student: the batches they were added to, with course, trainer, mentor and shortcuts. */
export function BatchesPage() {
  const { data: batches = [], isLoading, error, refetch } = useBatches();
  const { data: resources = [] } = useClassResources();
  const { data: assessments = [] } = useMyAssessments();
  const { data: classrooms = [], isLoading: classroomLoading } = useMyClassroom();

  if (isLoading || classroomLoading) return <PageLoading />;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="My Batches" subtitle="Your batch, its course, trainer and mentor — plus the class content and assignments shared with it." />
      {error && <LoadError message={errorText(error, "Couldn't load your batches.")} onRetry={() => void refetch()} />}
      {batches.length === 0 && classrooms.length === 0 && !error ? (
        <EmptyState icon={<Layers size={28} />} title="You're not in a batch yet" description="When a Course Admin or your college adds you to a batch, it will show up here." />
      ) : (
        <>
          {batches.length > 0 && (
            <div className="mb-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
              {batches.map((b) => (
                <BatchCard
                  key={b.id}
                  batch={b}
                  resourceCount={resources.filter((r) => r.cohortId === b.id || (r.cohortId === null && r.courseId === b.course?.id)).length}
                  assignments={assessments.filter((a) => a.courseId === b.course?.id && (a.cohortId === null || a.cohortId === b.id))}
                />
              ))}
            </div>
          )}
          {classrooms.length > 0 && (
            <>
              <h2 className="mb-3 text-lg font-semibold text-slate-900">My course schedule</h2>
              <StudentCourseActivity courses={classrooms} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function BatchCard({
  batch,
  resourceCount,
  assignments,
}: {
  batch: CohortDto;
  resourceCount: number;
  assignments: { submission: unknown }[];
}) {
  const st = batchStatus(batch.startDate, batch.endDate, new Date(), batch.status);
  const todo = assignments.filter((a) => !a.submission).length;
  return (
    <Card>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-slate-900">{batch.name}</h2>
          <p className="text-xs text-slate-500">{batch.collegeName}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Badge tone={st.tone}>{st.label}</Badge>
          <Badge tone={PHASE_TONE[batch.phase]}>{PHASE_LABEL[batch.phase]}</Badge>
        </div>
      </div>
      {batch.description && <p className="mb-3 text-sm text-slate-600">{batch.description}</p>}

      <div className="grid grid-cols-2 gap-2 text-sm">
        <Info icon={<BookOpen size={13} />} label="Course" value={batch.course?.title ?? 'Not assigned yet'} />
        <Info icon={<CalendarDays size={13} />} label="Dates" value={`${formatDate(batch.startDate)} – ${formatDate(batch.endDate)}`} />
        <Info icon={<UserRound size={13} />} label="Trainer" value={batch.trainer ? batch.trainer.name : 'Not assigned'} sub={batch.trainer?.email} />
        <Info icon={<UserRound size={13} />} label="Mentor" value={batch.mentor ? batch.mentor.name : 'Not assigned'} sub={batch.mentor?.email} />
        <Info icon={<Users size={13} />} label="Classmates" value={`${batch.studentCount} student${batch.studentCount === 1 ? "" : "s"}`} />
        <Info icon={<ClipboardCheck size={13} />} label="Assignments" value={`${assignments.length} total · ${todo} to do`} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {batch.course ? (
          <Link to={`/student/courses/${batch.course.id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
            Open course <ArrowRight size={14} />
          </Link>
        ) : (
          <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-500">The course will appear once it is assigned to this batch.</span>
        )}
        {batch.course && (
          <Link to={`/student/courses/${batch.course.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <FolderOpen size={14} /> Class content ({resourceCount})
          </Link>
        )}
        <Link to="/student/assignments" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <ClipboardCheck size={14} /> Assignments
        </Link>
      </div>
    </Card>
  );
}

function Info({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-2.5">
      <p className="flex items-center gap-1 text-[11px] text-slate-500">{icon}{label}</p>
      <p className="truncate font-medium text-slate-800" title={value}>{value}</p>
      {sub && <p className="truncate text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}
