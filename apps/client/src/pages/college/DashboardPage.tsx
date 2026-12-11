import { useEffect, useState, type FormEvent } from 'react';
import {
  CalendarPlus,
  GraduationCap,
  Users,
  UserCheck,
  UserX,
  BookOpen,
  ClipboardCheck,
  TrendingUp,
  AlertCircle,
  CheckCircle,
  XCircle,
  Clock,
} from 'lucide-react';

import { useCollegePlacements } from '../../features/college/data';

import {
  useCollegeFaculty,
  useCollegePrograms,
  useCollegeStatistics,
  useCollegeAttendanceReport,
  useCollegeEnrollmentRequests,
  useDecideCollegeEnrollmentRequest,
  useBulkApproveCollegeEnrollmentRequests,
} from '../../features/college/hooks';

import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PageLoading } from '../../components/ui/PageLoading';

export function DashboardPage() {
  const { data: programs, isLoading: programsLoading } = useCollegePrograms();
  const { data: faculty, isLoading: facultyLoading } = useCollegeFaculty();
  const { data: statistics, isLoading: statisticsLoading } = useCollegeStatistics();
  const {
    data: placements,
    isLoading: placementsLoading,
    isError: placementsError,
  } = useCollegePlacements();

  const {
    data: attendanceReport,
    isLoading: attendanceLoading,
    isError: attendanceError,
    refetch: refetchAttendance,
  } = useCollegeAttendanceReport();

  // Trainer Enrollment Requests
  const {
    data: enrollmentRequests,
    isLoading: enrollmentRequestsLoading,
    isError: enrollmentRequestsError,
  } = useCollegeEnrollmentRequests();

  const decideEnrollmentRequest = useDecideCollegeEnrollmentRequest();
  const bulkApproveEnrollmentRequests = useBulkApproveCollegeEnrollmentRequests();

  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [hosted, setHosted] = useState(false);
  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([]);

  const pendingRequests =
    enrollmentRequests?.filter((request) => request.status === 'pending') ?? [];

  useEffect(() => {
    const pendingIds = new Set(
      (enrollmentRequests ?? [])
        .filter((request) => request.status === 'pending')
        .map((request) => request.id)
    );
    setSelectedRequestIds((current) =>
      current.filter((requestId) => pendingIds.has(requestId))
    );
  }, [enrollmentRequests]);

  if (
    programsLoading ||
    facultyLoading ||
    statisticsLoading ||
    placementsLoading ||
    attendanceLoading ||
    enrollmentRequestsLoading
  ) {
    return <PageLoading />;
  }

  const totalPlacements = placements?.reduce((sum, item) => sum + item.placements, 0) ?? 0;

  const maxPlacements = Math.max(...(placements?.map((item) => item.placements) ?? [1]), 1);

  const totalStudents = statistics?.totalStudents ?? 0;
  const activeStudents = statistics?.activeStudents ?? 0;
  const inactiveStudents = statistics?.inactiveStudents ?? 0;
  const totalFaculty = statistics?.totalFaculty ?? 0;
  const totalTrainers = statistics?.totalTrainers ?? 0;
  const totalMentors = statistics?.totalMentors ?? 0;

  const totalPresent = attendanceReport?.reduce((sum, item) => sum + item.present, 0) ?? 0;
  const totalAbsent = attendanceReport?.reduce((sum, item) => sum + item.absent, 0) ?? 0;
  const totalExcused = attendanceReport?.reduce((sum, item) => sum + item.excused, 0) ?? 0;
  const totalMarked = totalPresent + totalAbsent + totalExcused;

  const overallAttendance =
    totalPresent + totalAbsent > 0
      ? Math.round((totalPresent / (totalPresent + totalAbsent)) * 100)
      : 0;

  const PROGRAM_BADGE = {
    published: { tone: 'green' as const, label: 'Active' },
    draft: { tone: 'slate' as const, label: 'Draft' },
    archived: { tone: 'amber' as const, label: 'Archived' },
  };

  const REQUEST_BADGE = {
    pending: { tone: 'amber' as const, label: 'Pending' },
    approved: { tone: 'green' as const, label: 'Approved' },
    rejected: { tone: 'red' as const, label: 'Rejected' },
    paid: { tone: 'green' as const, label: 'Paid' },
  };

  function handleHostEvent(event: FormEvent) {
    event.preventDefault();

    if (!eventTitle.trim() || !eventDate) return;

    setHosted(true);
    setEventTitle('');
    setEventDate('');
  }

  function handleDecision(requestId: string, decision: 'approved' | 'rejected') {
    decideEnrollmentRequest.mutate({
      requestId,
      decision,
    });
  }

  function toggleRequest(requestId: string) {
    setSelectedRequestIds((current) =>
      current.includes(requestId)
        ? current.filter((id) => id !== requestId)
        : [...current, requestId]
    );
  }

  function toggleAllPending() {
    const pendingIds = pendingRequests.map((request) => request.id);
    setSelectedRequestIds((current) =>
      current.length === pendingIds.length ? [] : pendingIds
    );
  }

  function handleBulkApprove() {
    if (selectedRequestIds.length === 0) return;
    bulkApproveEnrollmentRequests.mutate(selectedRequestIds, {
      onSuccess: () => setSelectedRequestIds([]),
    });
  }

  const allPendingSelected =
    pendingRequests.length > 0 &&
    selectedRequestIds.length === pendingRequests.length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mb-1 text-xl font-semibold text-slate-900">College Dashboard</h1>
        <p className="text-sm text-slate-500">
          Overview of students, faculty, programs, attendance, and placement performance.
        </p>
      </div>

      {/* Main Dashboard Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatCard
          image="/images/dashboard/courses.svg"
          label="Active Programs"
          value={String(programs?.filter((program) => program.status === 'published').length ?? 0)}
        />

        <StatCard
          image="/images/dashboard/students.svg"
          label="Total Students"
          value={String(totalStudents)}
        />

        <StatCard
          image="/images/dashboard/faculty.svg"
          label="Total Faculty"
          value={String(totalFaculty)}
        />

        <StatCard
          image="/images/dashboard/placements.svg"
          label="Placements"
          value={placementsError ? 'Unavailable' : String(totalPlacements)}
        />

        <StatCard
          image="/images/dashboard/students.svg"
          label="Active Students"
          value={String(activeStudents)}
        />
      </div>

      {/* Student and Faculty Statistics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-slate-900">Student Statistics</h2>
              <p className="mt-1 text-xs text-slate-500">
                College-wide student enrollment overview
              </p>
            </div>
            <GraduationCap className="text-blue-600" size={24} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-blue-50 p-3">
              <Users size={18} className="text-blue-600" />
              <p className="mt-2 text-xs text-slate-500">Total</p>
              <p className="text-2xl font-bold text-blue-700">{totalStudents}</p>
            </div>

            <div className="rounded-xl bg-green-50 p-3">
              <UserCheck size={18} className="text-green-600" />
              <p className="mt-2 text-xs text-slate-500">Active</p>
              <p className="text-2xl font-bold text-green-700">{activeStudents}</p>
            </div>

            <div className="rounded-xl bg-amber-50 p-3">
              <UserX size={18} className="text-amber-600" />
              <p className="mt-2 text-xs text-slate-500">Inactive</p>
              <p className="text-2xl font-bold text-amber-700">{inactiveStudents}</p>
            </div>
          </div>

          <div className="mt-5">
            <div className="mb-2 flex justify-between text-xs text-slate-500">
              <span>Active enrollment ratio</span>
              <span>
                {totalStudents ? `${Math.round((activeStudents / totalStudents) * 100)}%` : '0%'}
              </span>
            </div>

            <div className="h-3 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-green-500 transition-all"
                style={{
                  width: `${totalStudents ? (activeStudents / totalStudents) * 100 : 0}%`,
                }}
              />
            </div>
          </div>

          <p className="mt-3 text-xs text-slate-400">
            Active means having at least one active course enrollment.
          </p>
        </Card>

        <Card>
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-slate-900">Faculty Statistics</h2>
              <p className="mt-1 text-xs text-slate-500">Trainers and mentors overview</p>
            </div>
            <Users className="text-purple-600" size={24} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-blue-50 p-3">
              <Users size={18} className="text-blue-600" />
              <p className="mt-2 text-xs text-slate-500">Total Faculty</p>
              <p className="text-2xl font-bold text-blue-700">{totalFaculty}</p>
            </div>

            <div className="rounded-xl bg-purple-50 p-3">
              <BookOpen size={18} className="text-purple-600" />
              <p className="mt-2 text-xs text-slate-500">Trainers</p>
              <p className="text-2xl font-bold text-purple-700">{totalTrainers}</p>
            </div>

            <div className="rounded-xl bg-orange-50 p-3">
              <GraduationCap size={18} className="text-orange-600" />
              <p className="mt-2 text-xs text-slate-500">Mentors</p>
              <p className="text-2xl font-bold text-orange-700">{totalMentors}</p>
            </div>
          </div>

          <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-purple-500 transition-all"
              style={{
                width: `${totalFaculty ? (totalTrainers / totalFaculty) * 100 : 0}%`,
              }}
            />
            <div
              className="bg-orange-400 transition-all"
              style={{
                width: `${totalFaculty ? (totalMentors / totalFaculty) * 100 : 0}%`,
              }}
            />
          </div>

          <div className="mt-3 flex gap-5 text-xs text-slate-500">
            <span>● Trainers</span>
            <span>● Mentors</span>
          </div>
        </Card>
      </div>

      {/* Trainer Enrollment Requests */}
      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <GraduationCap className="text-blue-600" size={22} />
              <h2 className="font-semibold text-slate-900">Trainer Enrollment Requests</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Review requests from trainers to enroll existing college students into their courses.
            </p>
          </div>

          <div className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">
            {pendingRequests.length} Pending
          </div>
        </div>

        {pendingRequests.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={allPendingSelected}
                onChange={toggleAllPending}
                className="h-4 w-4 rounded border-slate-300"
              />
              Select all pending
            </label>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500">
                {selectedRequestIds.length} selected
              </span>
              <Button
                type="button"
                onClick={handleBulkApprove}
                disabled={
                  selectedRequestIds.length === 0 ||
                  bulkApproveEnrollmentRequests.isPending ||
                  decideEnrollmentRequest.isPending
                }
              >
                <CheckCircle size={16} />
                {bulkApproveEnrollmentRequests.isPending
                  ? 'Approving…'
                  : 'Approve selected'}
              </Button>
            </div>
          </div>
        )}

        {enrollmentRequestsError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4">
            <div className="flex items-center gap-2 text-red-700">
              <AlertCircle size={18} />
              <p className="text-sm font-medium">Unable to load enrollment requests.</p>
            </div>
            <p className="mt-1 text-xs text-red-600">
              Please check your connection and refresh the page.
            </p>
          </div>
        ) : !enrollmentRequests?.length ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center">
            <ClipboardCheck size={34} className="mx-auto text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-600">No enrollment requests found.</p>
            <p className="mt-1 text-xs text-slate-400">
              Requests submitted by trainers will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {enrollmentRequests.map((request) => {
              const statusBadge = REQUEST_BADGE[request.status];

              return (
                <div
                  key={request.id}
                  className={`rounded-xl border p-4 ${
                    selectedRequestIds.includes(request.id)
                      ? 'border-blue-300 bg-blue-50/30'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      {request.status === 'pending' && (
                        <input
                          type="checkbox"
                          checked={selectedRequestIds.includes(request.id)}
                          onChange={() => toggleRequest(request.id)}
                          aria-label={`Select request for ${request.student.email}`}
                          className="mt-1 h-4 w-4 rounded border-slate-300"
                        />
                      )}
                      <div>
                        <h3 className="font-semibold text-slate-900">
                          {request.course.title}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Course enrollment request
                        </p>
                      </div>
                    </div>

                    <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs text-slate-500">Student</p>
                      <p className="mt-1 break-all text-sm font-medium text-slate-800">
                        {request.student.email}
                      </p>
                    </div>

                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs text-slate-500">Requested by Trainer</p>
                      <p className="mt-1 break-all text-sm font-medium text-slate-800">
                        {request.trainer.email}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                    <Clock size={14} />
                    Requested on: {new Date(request.requestedAt).toLocaleDateString()}
                  </div>

                  {request.status === 'pending' && (
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={
                          decideEnrollmentRequest.isPending ||
                          bulkApproveEnrollmentRequests.isPending
                        }
                        onClick={() => handleDecision(request.id, 'approved')}
                        className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle size={16} />
                        Approve
                      </button>

                      <button
                        type="button"
                        disabled={
                          decideEnrollmentRequest.isPending ||
                          bulkApproveEnrollmentRequests.isPending
                        }
                        onClick={() => handleDecision(request.id, 'rejected')}
                        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <XCircle size={16} />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {decideEnrollmentRequest.isError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3">
            <p className="text-sm text-red-700">
              Unable to update the enrollment request. Please try again.
            </p>
          </div>
        )}

        {bulkApproveEnrollmentRequests.isError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3">
            <p className="text-sm text-red-700">
              Unable to approve the selected requests. Please try again.
            </p>
          </div>
        )}

        {bulkApproveEnrollmentRequests.data && (
          <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3">
            <p className="text-sm font-medium text-green-800">
              Bulk approval completed
            </p>
            <p className="mt-1 text-xs text-green-700">
              {bulkApproveEnrollmentRequests.data.summary.approved} approved,{' '}
              {bulkApproveEnrollmentRequests.data.summary.skipped} skipped.
            </p>
          </div>
        )}
      </Card>

      {/* Course-wise Attendance Report */}
      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck className="text-blue-600" size={21} />
              <h2 className="font-semibold text-slate-900">Course-wise Attendance Report</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Attendance recorded by trainers for your college students
            </p>
          </div>

          <Button type="button" onClick={() => refetchAttendance()}>
            Refresh
          </Button>
        </div>

        {attendanceError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4">
            <div className="flex items-center gap-2 text-red-700">
              <AlertCircle size={18} />
              <p className="text-sm font-medium">Unable to load attendance report.</p>
            </div>
            <p className="mt-1 text-xs text-red-600">Please check your connection and try again.</p>
            <button
              type="button"
              onClick={() => refetchAttendance()}
              className="mt-3 text-sm font-semibold text-red-700 underline"
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-blue-50 p-3">
                <BookOpen size={18} className="text-blue-600" />
                <p className="mt-2 text-xs text-slate-500">Courses</p>
                <p className="text-2xl font-bold text-blue-700">{attendanceReport?.length ?? 0}</p>
              </div>

              <div className="rounded-xl bg-green-50 p-3">
                <UserCheck size={18} className="text-green-600" />
                <p className="mt-2 text-xs text-slate-500">Present</p>
                <p className="text-2xl font-bold text-green-700">{totalPresent}</p>
              </div>

              <div className="rounded-xl bg-red-50 p-3">
                <UserX size={18} className="text-red-600" />
                <p className="mt-2 text-xs text-slate-500">Absent</p>
                <p className="text-2xl font-bold text-red-700">{totalAbsent}</p>
              </div>

              <div className="rounded-xl bg-amber-50 p-3">
                <AlertCircle size={18} className="text-amber-600" />
                <p className="mt-2 text-xs text-slate-500">Excused</p>
                <p className="text-2xl font-bold text-amber-700">{totalExcused}</p>
              </div>
            </div>

            <div className="mb-5 rounded-xl border border-slate-100 p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp size={18} className="text-blue-600" />
                  <span className="text-sm font-medium text-slate-700">Overall Attendance</span>
                </div>
                <span className="text-xl font-bold text-slate-900">{overallAttendance}%</span>
              </div>

              <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-green-500 transition-all"
                  style={{ width: `${overallAttendance}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Based on present and absent records. Excused records are excluded.
                {` ${totalMarked} total records.`}
              </p>
            </div>

            {!attendanceReport?.length ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center">
                <ClipboardCheck size={34} className="mx-auto text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-600">
                  No course attendance data available yet.
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Courses with active or completed college enrollments will appear here. Attendance
                  will update after trainers mark students present, absent, or excused.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="px-3 py-3 font-medium">Course</th>
                      <th className="px-3 py-3 text-center font-medium">Enrolled</th>
                      <th className="px-3 py-3 text-center font-medium">Present</th>
                      <th className="px-3 py-3 text-center font-medium">Absent</th>
                      <th className="px-3 py-3 text-center font-medium">Excused</th>
                      <th className="px-3 py-3 text-center font-medium">Attendance</th>
                    </tr>
                  </thead>

                  <tbody>
                    {attendanceReport.map((course) => (
                      <tr
                        key={course.courseId}
                        className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                      >
                        <td className="px-3 py-4">
                          <p className="text-sm font-semibold text-slate-800">
                            {course.courseTitle}
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            {course.totalRecords} attendance records
                          </p>
                        </td>

                        <td className="px-3 py-4 text-center text-sm font-medium text-slate-700">
                          {course.studentsEnrolled}
                        </td>

                        <td className="px-3 py-4 text-center">
                          <span className="font-semibold text-green-700">{course.present}</span>
                        </td>

                        <td className="px-3 py-4 text-center">
                          <span className="font-semibold text-red-600">{course.absent}</span>
                        </td>

                        <td className="px-3 py-4 text-center">
                          <span className="font-semibold text-amber-600">{course.excused}</span>
                        </td>

                        <td className="px-3 py-4 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span className="text-sm font-bold text-slate-800">
                              {course.attendancePercentage}%
                            </span>
                            <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-green-500"
                                style={{
                                  width: `${course.attendancePercentage}%`,
                                }}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Programs and Faculty Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold text-slate-900">Programs / Active Courses</h2>

          <div className="flex flex-col divide-y divide-slate-100">
            {programs?.length === 0 && (
              <p className="py-4 text-sm text-slate-400">
                No students at this college have enrolled in a course yet.
              </p>
            )}

            {programs?.map((program) => {
              const badge = PROGRAM_BADGE[program.status];

              return (
                <div
                  key={program.courseId}
                  className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-800">{program.title}</p>
                    <p className="text-xs text-slate-500">
                      {program.studentsEnrolled} students enrolled
                    </p>
                  </div>

                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold text-slate-900">Faculty Overview</h2>

          <div className="flex flex-col divide-y divide-slate-100">
            {faculty?.length === 0 && (
              <p className="py-4 text-sm text-slate-400">
                No trainers or mentors are linked to this college yet.
              </p>
            )}

            {faculty?.map((member) => (
              <div
                key={member.userId}
                className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">{member.email}</p>
                  <p className="text-xs capitalize text-slate-500">{member.role}</p>
                </div>

                <span className="text-xs text-slate-500">
                  {member.workload} {member.role === 'trainer' ? 'teams' : 'students'}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Placements and Events */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold text-slate-900">Placement Stats</h2>

          {placementsError ? (
            <p className="text-sm text-red-600">Placement statistics could not be loaded.</p>
          ) : placements?.length ? (
            <div className="flex flex-col gap-3">
              {placements.map((stat) => (
                <div key={stat.domain}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="text-slate-700">{stat.domain}</span>
                    <span className="text-slate-500">{stat.placements}</span>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600"
                      style={{
                        width: `${(stat.placements / maxPlacements) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No placement records found yet.</p>
          )}
        </Card>

        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900">
            <CalendarPlus size={16} />
            Host an Event
          </h2>

          <form onSubmit={handleHostEvent} className="flex flex-col gap-3">
            <Input
              placeholder="Event title"
              value={eventTitle}
              onChange={(event) => setEventTitle(event.target.value)}
            />

            <Input
              type="date"
              value={eventDate}
              onChange={(event) => setEventDate(event.target.value)}
            />

            <Button type="submit" disabled={!eventTitle.trim() || !eventDate}>
              Host Event
            </Button>

            {hosted && (
              <p className="text-xs text-green-600">Event added to the shared calendar.</p>
            )}
          </form>
        </Card>
      </div>
    </div>
  );
}
