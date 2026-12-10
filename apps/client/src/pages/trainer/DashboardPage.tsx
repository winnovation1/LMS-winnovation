
import { useState } from 'react';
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
  useTrainerStats,
  useTrainerStudents,
  useTrainerSubmissions,
} from '../../features/trainer/data';

import {
  useMyTeams,
  useTeachingCourses,
} from '../../features/trainer/hooks';

import { Card } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PageLoading } from '../../components/ui/PageLoading';

export function DashboardPage() {
  const { data: stats, isLoading: statsLoading } = useTrainerStats();
  const { data: students, isLoading: studentsLoading } = useTrainerStudents();
  const { data: courses, isLoading: coursesLoading } = useTeachingCourses();
  const { data: submissions, isLoading: submissionsLoading } =
    useTrainerSubmissions();
  const { data: teams, isLoading: teamsLoading } = useMyTeams();

  const [grades, setGrades] = useState<Record<string, string>>({});
  const [graded, setGraded] = useState<Record<string, boolean>>({});

  const isLoading =
    statsLoading ||
    studentsLoading ||
    coursesLoading ||
    submissionsLoading ||
    teamsLoading;

  if (isLoading) {
    return <PageLoading />;
  }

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
        <StatCard
          image="/images/dashboard/students.svg"
          label="Students Assigned"
          value={String(stats?.studentsAssigned ?? 0)}
        />
        <StatCard
          image="/images/dashboard/courses.svg"
          label="Courses Teaching"
          value={String(stats?.coursesTeaching ?? 0)}
        />
        <StatCard
          image="/images/dashboard/clock.svg"
          label="Sessions Today"
          value={String(stats?.sessionsToday ?? 0)}
        />
        <StatCard
          image="/images/dashboard/tasks.svg"
          label="Pending Grading"
          value={String(stats?.pendingGrading ?? 0)}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Students */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Users size={17} />
              Assigned Students
            </h2>
            <Badge tone="blue">
              {students?.length ?? 0} Students
            </Badge>
          </div>

          <div className="flex flex-col divide-y divide-slate-100">
            {!students?.length ? (
              <p className="py-4 text-sm text-slate-400">
                No students assigned yet.
              </p>
            ) : (
              students.map((student) => (
                <div
                  key={student.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">
                      {student.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {student.course}
                    </p>
                  </div>

                  <div className="shrink-0 text-right text-xs text-slate-500">
                    <p>Score: {student.score}</p>
                    <p className="text-slate-400">
                      {student.lastActivityLabel}
                    </p>
                  </div>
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
              {courses?.length ?? 0} Courses
            </Badge>
          </div>

          <div className="flex flex-col gap-3">
            {!courses?.length ? (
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
                        course.status === 'published' ? 'green' : 'slate'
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

                    <Link
                      to={`/trainer/courses/${course.id}?attendance=next`}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
                    >
                      <ClipboardCheck size={15} />
                      Take Attendance
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Assignment Submissions */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">
              Assignment Submissions
            </h2>
            <Badge tone="blue">
              {submissions?.length ?? 0} Submissions
            </Badge>
          </div>

          <div className="flex flex-col divide-y divide-slate-100">
            {!submissions?.length ? (
              <p className="py-4 text-sm text-slate-400">
                No assignment submissions available.
              </p>
            ) : (
              submissions.map((submission) => {
                const isGraded =
                  submission.status === 'graded' ||
                  Boolean(graded[submission.id]);

                return (
                  <div
                    key={submission.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        {submission.assignmentTitle}
                      </p>
                      <p className="text-xs text-slate-500">
                        {submission.studentName} · Submitted{' '}
                        {submission.submittedLabel}
                      </p>
                    </div>

                    {isGraded ? (
                      <Badge tone="green">
                        Graded {submission.grade ?? grades[submission.id]}%
                      </Badge>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="Grade"
                          className="w-20"
                          value={grades[submission.id] ?? ''}
                          onChange={(event) =>
                            setGrades((previous) => ({
                              ...previous,
                              [submission.id]: event.target.value,
                            }))
                          }
                        />

                        <Button
                          variant="secondary"
                          disabled={
                            grades[submission.id] === undefined ||
                            (grades[submission.id] ?? '').trim() === '' ||
                            !Number.isFinite(Number(grades[submission.id])) ||
                            Number(grades[submission.id]) < 0 ||
                            Number(grades[submission.id]) > 100
                          }
                          onClick={() =>
                            setGraded((previous) => ({
                              ...previous,
                              [submission.id]: true,
                            }))
                          }
                        >
                          Submit Grade
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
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
                      {team.mentorId ? 'Mentor assigned' : 'No mentor yet'}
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
