
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarPlus, CheckCircle2, FileSpreadsheet, XCircle } from 'lucide-react';
import type { AssessmentType, AttendanceStatus, CourseSessionDto } from '@forge-loom/shared-types';
import {
  useCourseAssessments,
  useCourseSessions,
  useCreateAssessment,
  useMarkAttendance,
  useRoster,
  useSessionAttendance,
  useUpdateSession,
} from '../../features/trainer/hooks';

import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PageLoading } from '../../components/ui/PageLoading';
import { Modal } from '../../components/ui/Modal';
import { CertificateRoster } from '../../features/certificates/CertificateRoster';
import { ClassQuizManager } from '../../features/assessments/ClassQuizManager';
import { ClassWorkModal } from '../../features/assessments/ClassWorkModal';
import { exportRowsToExcel, parseAttendanceStatusSheet } from '../../lib/attendanceImport';

const ASSESSMENT_TYPES: { value: AssessmentType; label: string }[] = [
  { value: 'exam', label: 'Exam' },
  { value: 'assignment', label: 'Assignment' },
];

const STATUS_BADGE: Record<
  CourseSessionDto['status'],
  { tone: 'blue' | 'green' | 'red'; label: string }
> = {
  scheduled: { tone: 'blue', label: 'Scheduled' },
  completed: { tone: 'green', label: 'Completed' },
  cancelled: { tone: 'red', label: 'Cancelled' },
};

const ATTENDANCE_OPTIONS: {
  value: AttendanceStatus;
  label: string;
}[] = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'excused', label: 'Excused' },
];

export function CourseSessionsPage() {
  const { id: courseId } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: sessions, isLoading: sessionsLoading } =
    useCourseSessions(courseId);

  const { data: roster, isLoading: rosterLoading } =
    useRoster(courseId);

  const { data: assessments, isLoading: assessmentsLoading } =
    useCourseAssessments(courseId);

  const updateSession = useUpdateSession(courseId);
  const markAttendance = useMarkAttendance(courseId);
  const createAssessment = useCreateAssessment(courseId);

  const [attendanceSession, setAttendanceSession] = useState<CourseSessionDto | null>(null);
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [importMessage, setImportMessage] = useState('');

  const [cancelSession, setCancelSession] =
    useState<CourseSessionDto | null>(null);
  const [scheduleSession, setScheduleSession] = useState<CourseSessionDto | null>(null);
  const [scheduledAt, setScheduledAt] = useState('');
  const [meetingLink, setMeetingLink] = useState('');

  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [classWorkSession, setClassWorkSession] = useState<CourseSessionDto | null>(null);

  const [assessmentTitle, setAssessmentTitle] = useState('');
  const [assessmentType, setAssessmentType] =
    useState<AssessmentType>('assignment');
  const [assessmentDate, setAssessmentDate] = useState('');
  const [assessmentSessionId, setAssessmentSessionId] = useState('');
  const [assessmentTopic, setAssessmentTopic] = useState('');

  // Fetch saved attendance whenever a session is selected.
  const {
    data: attendanceRecords,
    isLoading: attendanceLoading,
    isFetched: attendanceFetched,
  } = useSessionAttendance(attendanceSession?.id);

  // Calculate counts from actual saved database records.
  const attendanceSummary = useMemo(() => {
    const counts: Record<AttendanceStatus, number> = {
      present: 0,
      absent: 0,
      excused: 0,
    };

    (attendanceRecords ?? []).forEach((record) => {
      counts[record.status]++;
    });

    return counts;
  }, [attendanceRecords]);

  const sortedSessions = useMemo(
    () =>
      [...(sessions ?? [])].sort(
        (a, b) => a.dayNumber - b.dayNumber
      ),
    [sessions]
  );

  // Open the next scheduled session from the dashboard.
  useEffect(() => {
    if (sessionsLoading || searchParams.get('attendance') !== 'next') {
      return;
    }

    const nextSession =
      sortedSessions.find((session) => session.status === 'scheduled') ??
      sortedSessions.find((session) => session.status !== 'cancelled');

    if (nextSession) {
      setAttendanceSession(nextSession);
      setMarks({});
      setActionError(null);
    }

    setSearchParams(
      (previous) => {
        const updated = new URLSearchParams(previous);
        updated.delete('attendance');
        return updated;
      },
      { replace: true }
    );
  }, [sessionsLoading, sortedSessions, searchParams, setSearchParams]);

  // Load previously saved attendance into the form.
  useEffect(() => {
    if (!attendanceSession || !attendanceFetched || !attendanceRecords) {
      return;
    }

    const savedMarks: Record<string, AttendanceStatus> = {};

    attendanceRecords.forEach((record) => {
      savedMarks[record.studentId] = record.status;
    });

    setMarks(savedMarks);
  }, [attendanceSession?.id, attendanceFetched, attendanceRecords]);

  if (sessionsLoading || rosterLoading || assessmentsLoading) {
    return <PageLoading />;
  }

  async function importAttendanceSheet(file: File | undefined) {
    if (!file || !roster) return;
    setImportMessage('');
    try {
      const result = await parseAttendanceStatusSheet(
        await file.arrayBuffer(),
        roster.map((entry) => ({ email: entry.email }))
      );
      const idByEmail = new Map(roster.map((entry) => [entry.email, entry.studentId]));
      setMarks((previous) => {
        const next = { ...previous };
        for (const [email, status] of Object.entries(result.statuses)) {
          const id = idByEmail.get(email);
          if (id) next[id] = status;
        }
        return next;
      });
      setImportMessage(
        `Filled ${result.matchedCount} of ${result.totalRows} rows from ${file.name}. Review, then save.` +
          (result.unmatched.length
            ? ` Not matched: ${result.unmatched.slice(0, 5).join(', ')}${result.unmatched.length > 5 ? '…' : ''}`
            : '')
      );
    } catch {
      setImportMessage("That file couldn't be read. Use an .xlsx, .xls or .csv with email and status columns.");
    }
  }

  function exportAttendanceSheet() {
    if (!attendanceSession || !roster) return;
    void exportRowsToExcel(
      roster.map((entry) => ({
        email: entry.email,
        status: marks[entry.studentId] ?? 'present',
      })),
      `Day ${attendanceSession.dayNumber}`,
      `attendance-day-${attendanceSession.dayNumber}.xlsx`
    );
  }

  function openAttendance(session: CourseSessionDto) {
    if (session.status === 'cancelled') {
      return;
    }

    setAttendanceSession(session);
    setMarks({});
    setImportMessage('');
    setActionError(null);
  }

  async function submitAttendance() {
    if (!attendanceSession || !roster || attendanceLoading) {
      return;
    }

    setActionError(null);

    try {
      await markAttendance.mutateAsync({
        sessionId: attendanceSession.id,
        records: roster.map((entry) => ({
          studentId: entry.studentId,
          status: marks[entry.studentId] ?? 'present',
        })),
      });

      setAttendanceSession(null);
      setMarks({});
    } catch {
      setActionError(
        'Could not save attendance. Please try again.'
      );
    }
  }

  function openCancel(session: CourseSessionDto) {
    setCancelSession(session);
    setCancelReason('');
    setActionError(null);
  }

  function toDateTimeInput(value: string) {
    const date = new Date(value);
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 16);
  }

  function openSchedule(session: CourseSessionDto) {
    setScheduleSession(session);
    setScheduledAt(toDateTimeInput(session.scheduledDate));
    setMeetingLink(session.meetingLink ?? '');
    setActionError(null);
  }

  async function saveSchedule() {
    if (!scheduleSession || !scheduledAt) return;
    setActionError(null);
    try {
      await updateSession.mutateAsync({
        sessionId: scheduleSession.id,
        scheduledDate: new Date(scheduledAt).toISOString(),
        meetingLink: meetingLink.trim() || null,
      });
      setScheduleSession(null);
    } catch {
      setActionError('Could not update this class schedule. Please try again.');
    }
  }

  async function confirmCancel() {
    if (!cancelSession || !cancelReason.trim()) {
      return;
    }

    setActionError(null);

    try {
      await updateSession.mutateAsync({
        sessionId: cancelSession.id,
        status: 'cancelled',
        cancelReason: cancelReason.trim(),
      });

      setCancelSession(null);
    } catch {
      setActionError(
        'Could not cancel this session. Please try again.'
      );
    }
  }

  async function handleAddAssessment() {
    if (!assessmentTitle.trim() || !assessmentDate) {
      return;
    }
    if (assessmentType === 'assignment' && (!assessmentSessionId || !assessmentTopic.trim())) {
      setActionError('Select a class and enter the assignment topic.');
      return;
    }

    try {
      await createAssessment.mutateAsync({
        title: assessmentTitle.trim(),
        type: assessmentType,
        scheduledDate: new Date(assessmentDate).toISOString(),
        ...(assessmentSessionId && { sessionId: assessmentSessionId }),
        ...(assessmentTopic.trim() && { topic: assessmentTopic.trim() }),
      });

      setAssessmentTitle('');
      setAssessmentDate('');
      setAssessmentSessionId('');
      setAssessmentTopic('');
    } catch {
      setActionError(
        'Could not add the assessment. Please try again.'
      );
    }
  }

  return (
    <div>
      <div className="mb-6">
        <Link
          to="/trainer/sessions"
          className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600"
        >
          <ArrowLeft size={13} /> All sessions
        </Link>
        <h1 className="text-xl font-semibold text-slate-900">
          Session Calendar
        </h1>

        <p className="text-sm text-slate-500">
          Manage sessions, mark attendance and track students.
        </p>
      </div>

      {/* Assessments */}
      <Card className="mb-6">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
          <CalendarPlus size={16} />
          Assessments
        </h2>

        <div className="mb-4 flex flex-col divide-y divide-slate-100">
          {assessments?.length === 0 && (
            <p className="py-2 text-sm text-slate-400">
              No assessments scheduled yet.
            </p>
          )}

          {assessments?.map((assessment) => (
            <div
              key={assessment.id}
              className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
            >
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium text-slate-800">
                  {assessment.title}
                </p>

                <Badge tone="amber">{assessment.type}</Badge>
              </div>

              <span className="text-xs text-slate-500">
                {new Date(
                  assessment.scheduledDate
                ).toLocaleDateString()}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Title"
            className="flex-1"
            value={assessmentTitle}
            onChange={(e) => setAssessmentTitle(e.target.value)}
          />

          <select
            value={assessmentType}
            onChange={(e) =>
              setAssessmentType(e.target.value as AssessmentType)
            }
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            {ASSESSMENT_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <Input
            type="date"
            value={assessmentDate}
            onChange={(e) => setAssessmentDate(e.target.value)}
          />
          {assessmentType === 'assignment' && (
            <>
              <select
                value={assessmentSessionId}
                onChange={(e) => {
                  const session = sortedSessions.find((item) => item.id === e.target.value);
                  setAssessmentSessionId(e.target.value);
                  setAssessmentTopic(session?.topic ?? '');
                }}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">Select class</option>
                {sortedSessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    Day {session.dayNumber} · {new Date(session.scheduledDate).toLocaleDateString()}
                  </option>
                ))}
              </select>
              <Input
                placeholder="Topic"
                value={assessmentTopic}
                onChange={(e) => setAssessmentTopic(e.target.value)}
              />
            </>
          )}

          <Button
            onClick={handleAddAssessment}
            disabled={
              createAssessment.isPending ||
              !assessmentTitle.trim() ||
              !assessmentDate ||
              (assessmentType === 'assignment' && (!assessmentSessionId || !assessmentTopic.trim()))
            }
          >
            Add
          </Button>
        </div>
      </Card>

      {courseId && <CertificateRoster courseId={courseId} />}

      {/* Sessions */}
      {sortedSessions.length === 0 && (
        <Card>
          <p className="py-8 text-center text-sm text-slate-400">
            No classes have been scheduled for this course yet. Use the Classes section
            to schedule a class before taking attendance.
          </p>
        </Card>
      )}

      <div className="flex flex-col gap-3">
        {sortedSessions.map((session) => {
          const badge = STATUS_BADGE[session.status];

          return (
            <Card
              key={session.id}
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <button
                type="button"
                disabled={session.status === 'cancelled'}
                onClick={() => openAttendance(session)}
                className="flex-1 cursor-pointer text-left disabled:cursor-not-allowed"
              >
                <p className="text-sm font-semibold text-slate-900 hover:text-blue-600">
                  {session.topic || `Day ${session.dayNumber}`}
                </p>

                <p className="text-xs text-slate-500">
                  {new Date(
                    session.scheduledDate
                  ).toLocaleDateString()}
                  {' · '}
                  {new Date(session.scheduledDate).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}

                  {session.status === 'cancelled' &&
                  session.cancelReason
                    ? ` · Cancelled: ${session.cancelReason}`
                    : ''}
                </p>

                {session.status !== 'cancelled' && (
                  <p className="mt-1 text-xs text-blue-600">
                    {session.status === 'completed'
                      ? 'Click to view or edit attendance'
                      : 'Click to mark attendance'}
                  </p>
                )}
              </button>

              <div className="flex items-center gap-2">
                <Badge tone={badge.tone}>
                  {badge.label}
                </Badge>

                {courseId && (
                  <ClassQuizManager
                    courseId={courseId}
                    session={session}
                    assessment={assessments?.find(
                      (assessment) => assessment.courseSessionId === session.id && assessment.type === 'quiz'
                    )}
                  />
                )}

                {courseId &&
                  session.status !== 'cancelled' &&
                  session.endsAt &&
                  new Date(session.endsAt).getTime() <= Date.now() &&
                  !assessments?.some(
                    (assessment) =>
                      assessment.courseSessionId === session.id && assessment.type === 'assignment'
                  ) && (
                    <Button variant="secondary" onClick={() => setClassWorkSession(session)}>
                      Publish PDF assignment
                    </Button>
                  )}

                {session.status === 'scheduled' && (
                  <>
                    <Button variant="secondary" onClick={() => openSchedule(session)}>
                      Edit schedule
                    </Button>
                    <Button variant="secondary" onClick={() => openCancel(session)}>
                      Cancel
                    </Button>
                  </>
                )}

                {session.status !== 'cancelled' && (
                  <Button onClick={() => openAttendance(session)}>
                    {session.status === 'completed'
                      ? 'Edit Attendance'
                      : 'Take Attendance'}
                  </Button>
                )}
              </div>
              {session.meetingLink && (
                <a
                  href={session.meetingLink}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full break-all text-xs text-blue-600 hover:underline"
                >
                  Join class: {session.meetingLink}
                </a>
              )}
            </Card>
          );
        })}
      </div>

      {courseId && (
        <ClassWorkModal
          courseId={courseId}
          session={classWorkSession}
          onClose={() => setClassWorkSession(null)}
        />
      )}

      {/* Attendance modal */}
      <Modal
        open={Boolean(attendanceSession)}
        onClose={() => {
          if (!markAttendance.isPending) {
            setAttendanceSession(null);
          }
        }}
      >
        {attendanceSession && (
          <>
            <h2 className="mb-1 text-lg font-semibold text-slate-900">
              Attendance — Day {attendanceSession.dayNumber}
            </h2>

            <p className="mb-4 text-sm text-slate-500">
              {attendanceSession.status === 'completed'
                ? 'Review or update the saved attendance records.'
                : 'Mark each student present, absent or excused.'}
            </p>

            {attendanceLoading && (
              <p className="mb-3 text-sm text-blue-600">
                Loading saved attendance...
              </p>
            )}

            {!attendanceLoading && attendanceFetched && (
              <p className="mb-3 text-xs text-green-700">
                Saved attendance loaded. You can update the records below.
              </p>
            )}

            {/* Saved attendance summary */}
            <div className="mb-4 grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-green-50 p-3 text-center">
                <p className="text-xs font-medium text-green-700">
                  Present
                </p>
                <p className="text-xl font-bold text-green-800">
                  {attendanceSummary.present}
                </p>
              </div>

              <div className="rounded-lg bg-red-50 p-3 text-center">
                <p className="text-xs font-medium text-red-700">
                  Absent
                </p>
                <p className="text-xl font-bold text-red-800">
                  {attendanceSummary.absent}
                </p>
              </div>

              <div className="rounded-lg bg-amber-50 p-3 text-center">
                <p className="text-xs font-medium text-amber-700">
                  Excused
                </p>
                <p className="text-xl font-bold text-amber-800">
                  {attendanceSummary.excused}
                </p>
              </div>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-200 p-2.5">
              <span className="mr-auto flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <FileSpreadsheet size={14} /> Excel attendance
              </span>
              <label className="cursor-pointer rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                Import Excel
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={attendanceLoading || !roster?.length}
                  onChange={(e) => {
                    void importAttendanceSheet(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                disabled={!roster?.length}
                onClick={exportAttendanceSheet}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Export Excel
              </button>
              {importMessage && (
                <p className="w-full text-xs text-slate-600">{importMessage}</p>
              )}
            </div>

            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">
                Student-wise Attendance
              </h3>

              <span className="text-xs text-slate-500">
                Last saved status
              </span>
            </div>

            <div className="mb-4 flex max-h-72 flex-col gap-2 overflow-y-auto">
              {roster?.length === 0 && (
                <p className="text-sm text-slate-400">
                  No enrolled students yet.
                </p>
              )}

              {roster?.map((entry) => {
                const savedRecord = attendanceRecords?.find(
                  (record) => record.studentId === entry.studentId
                );

                const savedStatus = savedRecord?.status;

                const savedStatusStyle =
                  savedStatus === 'present'
                    ? 'bg-green-50 text-green-700'
                    : savedStatus === 'absent'
                      ? 'bg-red-50 text-red-700'
                      : savedStatus === 'excused'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-500';

                return (
                  <div
                    key={entry.studentId}
                    className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="break-all text-sm text-slate-700">
                          {entry.email}
                        </span>

                        <p className="mt-1 text-xs text-slate-500">
                          Last saved:
                          <span
                            className={`ml-1 inline-block rounded px-2 py-0.5 font-semibold ${savedStatusStyle}`}
                          >
                            {savedStatus
                              ? savedStatus.toUpperCase()
                              : 'NOT SAVED'}
                          </span>
                        </p>
                      </div>

                      <div className="flex shrink-0 gap-1">
                        {ATTENDANCE_OPTIONS.map((option) => {
                          const selected =
                            (marks[entry.studentId] ?? 'present') ===
                            option.value;

                          return (
                            <button
                              key={option.value}
                              type="button"
                              disabled={attendanceLoading}
                              onClick={() =>
                                setMarks((previous) => ({
                                  ...previous,
                                  [entry.studentId]: option.value,
                                }))
                              }
                              className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                                selected
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {actionError && (
              <p className="mb-3 text-sm text-red-600">
                {actionError}
              </p>
            )}

            <div className="flex gap-3">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setAttendanceSession(null)}
                disabled={markAttendance.isPending}
              >
                Close
              </Button>

              <Button
                className="flex-1"
                onClick={submitAttendance}
                disabled={
                  markAttendance.isPending ||
                  attendanceLoading ||
                  !attendanceFetched ||
                  (roster?.length ?? 0) === 0
                }
              >
                {markAttendance.isPending
                  ? 'Saving…'
                  : 'Save Attendance'}
              </Button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={Boolean(scheduleSession)} onClose={() => setScheduleSession(null)}>
        {scheduleSession && (
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Schedule: {scheduleSession.topic || `Day ${scheduleSession.dayNumber}`}
            </h2>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Date and time</label>
              <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Class joining link</label>
              <Input type="url" value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} placeholder="https://…" />
            </div>
            {actionError && <p className="text-sm text-red-600">{actionError}</p>}
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setScheduleSession(null)}>Cancel</Button>
              <Button className="flex-1" onClick={saveSchedule} disabled={updateSession.isPending || !scheduledAt}>
                {updateSession.isPending ? 'Saving…' : 'Save schedule'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cancel session modal */}
      <Modal
        open={Boolean(cancelSession)}
        onClose={() => setCancelSession(null)}
      >
        {cancelSession && (
          <>
            <div className="mb-3 flex items-center gap-2 text-red-600">
              <XCircle size={20} />

              <h2 className="text-lg font-semibold text-slate-900">
                Cancel Day {cancelSession.dayNumber}
              </h2>
            </div>

            <label className="mb-1 block text-sm font-medium text-slate-700">
              Reason (required)
            </label>

            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              rows={3}
              className="mb-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="e.g. Trainer unavailable, venue conflict…"
            />

            {actionError && (
              <p className="mb-3 text-sm text-red-600">
                {actionError}
              </p>
            )}

            <div className="flex gap-3">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setCancelSession(null)}
              >
                Back
              </Button>

              <Button
                className="flex-1"
                onClick={confirmCancel}
                disabled={
                  updateSession.isPending || !cancelReason.trim()
                }
              >
                {updateSession.isPending
                  ? 'Cancelling…'
                  : 'Confirm Cancel'}
              </Button>
            </div>
          </>
        )}
      </Modal>

      <div className="mt-6 flex items-center gap-2 text-xs text-slate-400">
        <CheckCircle2 size={14} />

        Cancelled sessions are shown in red and never count against a
        student as an absence.
      </div>
    </div>
  );
}
