import { CalendarDays, ExternalLink } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/PageHeader';
import { useCourseClassActivity } from '../course-admin/hooks';

export function CourseClassActivity({ courseId }: { courseId: string }) {
  const { data, isLoading, error } = useCourseClassActivity(courseId);
  const course = data?.courses.find((item) => item.courseId === courseId);

  return (
    <Card>
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
        <CalendarDays size={17} /> Class schedule & attendance
      </h2>
      {isLoading ? (
        <p className="py-4 text-sm text-slate-500">Loading class activity…</p>
      ) : error ? (
        <p className="py-4 text-sm text-red-600">Class activity could not be loaded.</p>
      ) : !course?.sessions.length ? (
        <EmptyState title="No classes scheduled for this course" />
      ) : (
        <div className="divide-y divide-slate-100">
          {course.sessions.map(({ session, attendance, classWorks }) => (
            <div key={session.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {session.title || `Day ${session.dayNumber}`}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(session.scheduledDate).toLocaleString()}
                    {session.endsAt ? ` – ${new Date(session.endsAt).toLocaleTimeString()}` : ''}
                  </p>
                  {session.description && <p className="mt-1 text-xs text-slate-600">{session.description}</p>}
                  {session.meetingLink && (
                    <a href={session.meetingLink} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                      Meeting link <ExternalLink size={11} />
                    </a>
                  )}
                </div>
                <Badge tone={session.status === 'completed' ? 'green' : session.status === 'cancelled' ? 'red' : 'blue'}>
                  {session.status}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Attendance · {attendance.present} present · {attendance.absent} absent · {attendance.excused} excused
              </p>
              {attendance.records.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-blue-700">View student attendance ({attendance.records.length})</summary>
                  <div className="mt-1 divide-y divide-slate-100">
                    {attendance.records.map((record) => (
                      <p key={record.studentId} className="py-1 text-xs text-slate-600">
                        {record.studentName} · {record.studentEmail} · {record.status} · {new Date(record.markedAt).toLocaleString()}
                      </p>
                    ))}
                  </div>
                </details>
              )}
              {classWorks.map((work) => (
                <div key={work.id} className="mt-2 rounded-lg bg-slate-50 p-2.5">
                  <p className="text-xs font-medium text-slate-800">{work.title}</p>
                  <p className="text-[11px] text-slate-600">
                    {work.submittedCount} submitted · {work.pendingGradingCount} awaiting review · max {work.maxScore}
                    {work.dueDate ? ` · due ${new Date(work.dueDate).toLocaleString()}` : ''}
                  </p>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
