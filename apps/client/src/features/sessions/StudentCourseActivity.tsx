import { CalendarDays, ExternalLink, Video } from 'lucide-react';
import type { StudentCourseClassroomDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/PageHeader';
import { StudentAssignmentsList } from '../batches/StudentClassroom';

function attendanceTone(status: string | null): 'green' | 'red' | 'amber' | 'slate' {
  if (status === 'present') return 'green';
  if (status === 'absent') return 'red';
  if (status === 'excused') return 'amber';
  return 'slate';
}

export function StudentCourseActivity({ courses }: { courses: StudentCourseClassroomDto[] }) {
  if (!courses.length) {
    return <EmptyState icon={<CalendarDays size={24} />} title="No course schedule yet" />;
  }

  return (
    <div className="space-y-4">
      {courses.map((course) => (
        <Card key={course.courseId}>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-semibold text-slate-900">{course.courseTitle}</h2>
              {course.batchNames.length > 0 && (
                <p className="text-xs text-slate-500">Batch: {course.batchNames.join(', ')}</p>
              )}
            </div>
            <p className="text-xs text-slate-600">
              Attendance: {course.attendance.present} present · {course.attendance.absent} absent ·{' '}
              {course.attendance.excused} excused
              {course.attendance.attendancePercent !== null
                ? ` · ${course.attendance.attendancePercent}%`
                : ''}
            </p>
          </div>

          {course.sessions.length === 0 ? (
            <p className="py-2 text-sm text-slate-500">No classes have been scheduled for this course yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {course.sessions.map(({ session, status, markedAt }) => (
                <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">
                      {session.title || `Day ${session.dayNumber}`}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(session.scheduledDate).toLocaleString()}
                      {session.endsAt ? ` – ${new Date(session.endsAt).toLocaleTimeString()}` : ''}
                    </p>
                    {session.description && <p className="mt-1 text-xs text-slate-600">{session.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {session.status === 'cancelled' ? (
                      <Badge tone="red">Cancelled</Badge>
                    ) : (
                      <Badge tone={attendanceTone(status)}>
                        {status ? status[0]!.toUpperCase() + status.slice(1) : 'Attendance pending'}
                      </Badge>
                    )}
                    {session.meetingLink && session.status !== 'cancelled' && (
                      <a
                        href={session.meetingLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                      >
                        <Video size={13} /> Join <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                  {markedAt && (
                    <p className="w-full text-[11px] text-slate-400">
                      Attendance updated {new Date(markedAt).toLocaleString()}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 border-t border-slate-100 pt-3">
            <h3 className="mb-1 text-sm font-semibold text-slate-800">Class work</h3>
            <StudentAssignmentsList courseId={course.courseId} />
          </div>
        </Card>
      ))}
    </div>
  );
}
