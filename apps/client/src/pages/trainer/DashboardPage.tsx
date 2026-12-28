
import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import {
  ClipboardCheck,
  Layers,
  Laptop,
  MapPin,
  Users,
  BookOpen,
  ArrowRight,
} from 'lucide-react';

import {
  useMyTeams,
  useTrainerDashboardData,
} from '../../features/trainer/hooks';

import { useManagedAssessments, useBatches } from '../../features/batches/api';
import { Card } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { Badge } from '../../components/ui/Badge';
import { PageLoading } from '../../components/ui/PageLoading';
import { useAuth } from '../../auth/AuthContext';
import { apiRequest } from '../../lib/apiClient';
import type { CohortDetailDto } from '@forge-loom/shared-types';

export function DashboardPage() {
  const { user } = useAuth();
  const {
    stats,
    students,
    courses,
    isLoading: dashboardLoading,
  } = useTrainerDashboardData();

  const {
    data: teams,
    isLoading: teamsLoading,
  } = useMyTeams();

  const { data: assessments = [] } = useManagedAssessments();
  const { data: batches = [], isLoading: batchesLoading } = useBatches();
  const trainerBatches = batches.filter((batch) => batch.trainer?.id === user?.id && batch.course);
  const batchDetailQueries = useQueries({
    queries: trainerBatches.map((batch) => ({
      queryKey: ['batches', 'detail', batch.id],
      queryFn: () => apiRequest<{ cohort: CohortDetailDto }>(`/api/cohorts/${batch.id}`).then((response) => response.cohort),
    })),
  });
  const [studentQuery, setStudentQuery] = useState('');
  const [studentCourse, setStudentCourse] = useState('');


  if (dashboardLoading || teamsLoading || batchesLoading || batchDetailQueries.some((query) => query.isLoading)) {
    return <PageLoading />;
  }

  const toGrade = assessments.filter((a) => a.pendingGradingCount > 0);
  const upcomingAssessments = assessments
    .filter((a) => new Date(a.dueDate ?? a.scheduledDate) >= new Date())
    .slice(0, 4);

  // One row per student; students in several of your courses list them all.
  const studentQ = studentQuery.trim().toLowerCase();
  const batchStudents = trainerBatches.flatMap((batch, index) =>
    (batchDetailQueries[index]?.data?.members ?? [])
      .filter((member) => member.enrollmentStatus === 'active' || member.enrollmentStatus === 'completed')
      .map((member) => ({
        id: `${batch.course?.id}-${member.studentId}`,
        studentId: member.studentId,
        email: member.email,
        course: batch.course?.title ?? 'Assigned batch course',
        enrollmentStatus: member.enrollmentStatus as 'active' | 'completed',
      }))
  );
  const allStudentRows = [...students, ...batchStudents];
  const uniqueStudentRows = [...new Map(allStudentRows.map((row) => [`${row.studentId}:${row.course}`, row])).values()];
  const groupedStudents = [
    ...uniqueStudentRows
      .reduce((map, row) => {
        const entry = map.get(row.studentId) ?? { studentId: row.studentId, email: row.email, courses: [] as string[], statuses: [] as string[] };
        entry.courses.push(row.course);
        entry.statuses.push(row.enrollmentStatus);
        map.set(row.studentId, entry);
        return map;
      }, new Map<string, { studentId: string; email: string; courses: string[]; statuses: string[] }>())
      .values(),
  ].filter(
    (row) =>
      (!studentQ || row.email.toLowerCase().includes(studentQ)) &&
      (!studentCourse || row.courses.includes(studentCourse))
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          Trainer Dashboard
        </h1>

        <p className="mt-1 text-sm text-slate-500">
          Manage your students, courses, attendance and assignments.
        </p>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link to="/trainer/batches" aria-label="Students assigned, view batches" className="block rounded-xl transition hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
        <StatCard
          image="/images/dashboard/students.svg"
          label="Students Assigned"
          value={String(stats.studentsAssigned)}
        />
        </Link>

        <Link to="/trainer/courses" aria-label="Courses teaching, view assigned courses" className="block rounded-xl transition hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
        <StatCard
          image="/images/dashboard/courses.svg"
          label="Courses Teaching"
          value={String(stats.coursesTeaching)}
        />
        </Link>

        <Link to="/trainer/sessions?date=today" aria-label="Sessions today, view today's sessions" className="block rounded-xl transition hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
        <StatCard
          image="/images/dashboard/clock.svg"
          label="Sessions Today"
          value={String(stats.sessionsToday)}
        />
        </Link>

        <Link to="/trainer/assessments?status=pending" aria-label="Pending grading, view submissions awaiting grading" className="block rounded-xl transition hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
        <StatCard
          image="/images/dashboard/tasks.svg"
          label="Pending Grading"
          value={String(stats.pendingGrading)}
        />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">

        {/* Assigned Students */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Users size={17} />
              Assigned Students
            </h2>

            <Badge tone="blue">
              {stats.studentsAssigned} Students
            </Badge>
          </div>

          <div className="mb-3 flex flex-wrap gap-2">
            <input
              className="min-w-[160px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
              placeholder="Search students"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
            />
            <select
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm"
              value={studentCourse}
              onChange={(e) => setStudentCourse(e.target.value)}
            >
              <option value="">All courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.title}>{c.title}</option>
              ))}
            </select>
          </div>

          <div className="flex max-h-80 flex-col divide-y divide-slate-100 overflow-y-auto">
            {!groupedStudents.length ? (
              <p className="py-4 text-sm text-slate-400">
                  {allStudentRows.length
                  ? 'No students match your search.'
                  : 'No active or completed students enrolled in your courses yet.'}
              </p>
            ) : (
              groupedStudents.map((student) => (
                <div
                  key={student.studentId}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">
                      {student.email || student.studentId}
                    </p>
                    <p className="truncate text-xs text-slate-500" title={student.courses.join(', ')}>
                      {student.courses.join(' · ')}
                    </p>
                  </div>

                  <Badge tone={student.statuses.every((st) => st === 'completed') ? 'green' : 'blue'}>
                    {student.courses.length > 1
                      ? `${student.courses.length} courses`
                      : student.statuses[0]}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Courses */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <BookOpen size={17} />
              Courses You Teach
            </h2>

            <Badge tone="blue">
              {courses.length} Courses
            </Badge>
          </div>

          <div className="flex flex-col gap-3">
            {!courses.length ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center">
                <BookOpen
                  size={28}
                  className="mx-auto mb-2 text-slate-400"
                />

                <p className="text-sm font-medium text-slate-700">
                  No courses assigned
                </p>

                <p className="mt-1 text-xs text-slate-400">
                  A Course Admin needs to assign you as the trainer.
                </p>
              </div>
            ) : (
              courses.map((course) => (
                <div
                  key={course.id}
                  className="rounded-xl border border-slate-200 p-4 transition hover:border-blue-200 hover:bg-slate-50"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {course.title}
                      </h3>

                      <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                        {course.deliveryMode === 'online' ? (
                          <Laptop size={13} />
                        ) : (
                          <MapPin size={13} />
                        )}

                        {course.deliveryMode === 'online'
                          ? 'Online Course'
                          : 'Offline Course'}
                      </p>
                    </div>

                    <Badge
                      tone={
                        course.status === 'published'
                          ? 'green'
                          : 'slate'
                      }
                    >
                      {course.status}
                    </Badge>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to={`/trainer/courses/${course.id}`}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      View Course
                      <ArrowRight size={14} />
                    </Link>

{course.deliveryMode === 'offline' && (
                    <Link
                      to={`/trainer/courses/${course.id}?attendance=next`}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
                    >
                      <ClipboardCheck size={15} />
                      Take Attendance
                    </Link>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Assignment Submissions */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <ClipboardCheck size={17} />
              Assignment Submissions
            </h2>
            <Link to="/trainer/assessments" className="text-xs font-medium text-blue-600 hover:underline">
              Open assessments
            </Link>
          </div>

          {toGrade.length === 0 ? (
            <p className="py-2 text-sm text-slate-500">
              {assessments.length
                ? 'All submissions are graded.'
                : 'No assessments yet — create one from Assessments.'}
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-100">
              {toGrade.slice(0, 5).map((a) => (
                <Link
                  key={a.id}
                  to={`/trainer/assessments?open=${a.id}`}
                  className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{a.title}</p>
                    <p className="truncate text-xs text-slate-500">
                      {a.courseTitle}{a.cohortName ? ` · ${a.cohortName}` : ''}
                    </p>
                  </div>
                  <Badge tone="red">{a.pendingGradingCount} to grade</Badge>
                </Link>
              ))}
            </div>
          )}

          {upcomingAssessments.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Open / upcoming</p>
              {upcomingAssessments.map((a) => (
                <p key={a.id} className="flex justify-between gap-2 py-1 text-xs text-slate-600">
                  <span className="truncate">{a.title}</span>
                  <span className="shrink-0">{a.submittedCount}/{a.eligibleCount} submitted</span>
                </p>
              ))}
            </div>
          )}
        </Card>

        {/* Batches */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Layers size={17} />
              My Batches
            </h2>
            <Link to="/trainer/batches" className="text-xs font-medium text-blue-600 hover:underline">
              View all
            </Link>
          </div>
          {batches.length === 0 ? (
            <p className="text-sm text-slate-500">No batches assigned to you yet.</p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-100">
              {batches.slice(0, 4).map((b) => (
                <div key={b.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium text-slate-800">{b.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">{b.studentCount} students · {b.progressPercent}%</span>
                  </div>
                  <p className="truncate text-xs text-slate-500">{b.course?.title ?? 'No course'}</p>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Teams */}
        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900">
            <Layers size={17} />
            Teams Connection
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!teams?.length ? (
              <p className="text-sm text-slate-400 sm:col-span-2">
                No teams assigned to you yet — a College Admin manages team
                assignments.
              </p>
            ) : (
              teams.map((team) => (
                <div
                  key={team.id}
                  className="rounded-xl border border-slate-200 p-3"
                >
                  <p className="text-sm font-medium text-slate-900">
                    {team.name}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    {team.members.length} member
                    {team.members.length === 1 ? '' : 's'}
                  </p>

                  <div className="mt-2">
                    <Badge tone={team.mentorId ? 'blue' : 'slate'}>
                      {team.mentorId
                        ? 'Mentor assigned'
                        : 'No mentor yet'}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

      </div>
    </div>
  );
}
