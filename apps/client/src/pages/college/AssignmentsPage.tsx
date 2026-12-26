import { useMemo, useState } from 'react';
import { ArrowLeft, ClipboardCheck, ExternalLink, FileText, Search, Users } from 'lucide-react';
import type {
  CollegeAssignmentDto,
  CollegeAssignmentStudentDto,
} from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import {
  useCollegeAssignmentSummaries,
  useCollegeCourseAssignments,
  useCollegeCourses,
} from '../../features/college/api';
import { formatDate } from '../../features/batches/format';

const PAGE_SIZE = 20;

export function AssignmentsPage() {
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const coursesQuery = useCollegeCourses();
  const summariesQuery = useCollegeAssignmentSummaries();
  const assignmentsQuery = useCollegeCourseAssignments(selectedCourseId);
  const selectedCourse = (coursesQuery.data ?? []).find(
    (course) => course.courseId === selectedCourseId
  );
  const summaryByCourse = new Map(
    (summariesQuery.data ?? []).map((summary) => [summary.courseId, summary])
  );

  if (selectedCourseId) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Assignments"
          subtitle={selectedCourse?.title ?? 'Course assignment details'}
          actions={
            <Button variant="secondary" onClick={() => setSelectedCourseId(null)}>
              <ArrowLeft size={15} /> All courses
            </Button>
          }
        />
        <QueryState
          isLoading={assignmentsQuery.isLoading}
          error={assignmentsQuery.error}
          onRetry={() => void assignmentsQuery.refetch()}
        >
          {(assignmentsQuery.data ?? []).length === 0 ? (
            <Card>
              <EmptyState
                icon={<ClipboardCheck size={25} />}
                title="No assignments for this course"
                description="Assignments created by the trainer will appear here."
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {(assignmentsQuery.data ?? []).map((assignment) => (
                <AssignmentCard key={assignment.id} assignment={assignment} />
              ))}
            </div>
          )}
        </QueryState>
      </div>
    );
  }

  const listError = coursesQuery.error ?? summariesQuery.error;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignments"
        subtitle="Review course assignments and student submissions. This view is read-only."
      />
      <QueryState
        isLoading={coursesQuery.isLoading || summariesQuery.isLoading}
        error={listError}
        onRetry={() => {
          void coursesQuery.refetch();
          void summariesQuery.refetch();
        }}
      >
        {(coursesQuery.data ?? []).length === 0 ? (
          <Card>
            <EmptyState icon={<ClipboardCheck size={25} />} title="No courses to report on" />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {(coursesQuery.data ?? []).map((course) => {
              const summary = summaryByCourse.get(course.courseId);
              return (
                <Card key={course.courseId}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-semibold text-slate-900">{course.title}</h2>
                      <p className="mt-1 text-xs text-slate-500">
                        {course.trainer?.name ? `Trainer: ${course.trainer.name}` : 'Trainer not assigned'}
                      </p>
                    </div>
                    <Badge tone="blue">{course.status}</Badge>
                  </div>
                  <div className="my-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <SummaryValue label="Students" value={course.studentsEnrolled} />
                    <SummaryValue label="Assignments" value={summary?.assignmentCount ?? 0} />
                    <SummaryValue label="Submitted" value={summary?.submittedCount ?? 0} />
                    <SummaryValue label="Pending" value={summary?.pendingCount ?? 0} />
                  </div>
                  <Button variant="primary" onClick={() => setSelectedCourseId(course.courseId)}>
                    View assignments
                  </Button>
                </Card>
              );
            })}
          </div>
        )}
      </QueryState>
    </div>
  );
}

function SummaryValue({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 p-2.5">
      <p className="font-semibold text-slate-800">{value}</p>
      <p className="text-slate-500">{label}</p>
    </div>
  );
}

function AssignmentCard({ assignment }: { assignment: CollegeAssignmentDto }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedStudent, setSelectedStudent] = useState<CollegeAssignmentStudentDto | null>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const students = useMemo(
    () =>
      assignment.students.filter(
        (student) =>
          !normalizedQuery ||
          student.name.toLocaleLowerCase().includes(normalizedQuery) ||
          student.email.toLocaleLowerCase().includes(normalizedQuery)
      ),
    [assignment.students, normalizedQuery]
  );
  const pageCount = Math.max(1, Math.ceil(students.length / PAGE_SIZE));
  const visibleStudents = students.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-slate-900">{assignment.title}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {assignment.cohortName ? `Batch: ${assignment.cohortName} · ` : 'Course-wide · '}
            {assignment.trainerName ? `Trainer: ${assignment.trainerName} · ` : ''}
            Due {assignment.dueDate ? formatDate(assignment.dueDate) : 'No deadline'}
          </p>
          {assignment.instructions && (
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">{assignment.instructions}</p>
          )}
          {assignment.attachmentUrl && (
            <a
              href={assignment.attachmentUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
            >
              Assignment material <ExternalLink size={12} />
            </a>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <SummaryValue label="Assigned" value={assignment.assignedCount} />
          <SummaryValue label="Submitted" value={assignment.submittedCount} />
          <SummaryValue label="Pending" value={assignment.pendingCount} />
          <SummaryValue label="Awaiting grading" value={assignment.pendingEvaluationCount} />
        </div>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Users size={15} /> Student submissions
          </h3>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Search students"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
        {visibleStudents.length === 0 ? (
          <EmptyState
            icon={<FileText size={23} />}
            title={students.length ? 'No matching students' : 'No eligible students'}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Student</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Submitted</th>
                    <th className="py-2 pl-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleStudents.map((student) => (
                    <tr key={student.studentId}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-800">{student.name}</p>
                        <p className="text-xs text-slate-500">{student.email}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge
                          tone={
                            student.submission?.status === 'graded'
                              ? 'green'
                              : student.submission
                                ? 'blue'
                                : 'amber'
                          }
                        >
                          {student.submission?.status ?? 'Pending'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">
                        {student.submission ? formatDate(student.submission.submittedAt) : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          className="text-xs font-medium text-blue-600 hover:underline"
                          onClick={() => setSelectedStudent(student)}
                        >
                          View details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
              <span>
                {students.length === 0
                  ? '0 students'
                  : `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, students.length)} of ${students.length}`}
              </span>
              {pageCount > 1 && (
                <div className="flex gap-2">
                  <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={page === pageCount}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <Modal open={Boolean(selectedStudent)} onClose={() => setSelectedStudent(null)} size="lg">
        {selectedStudent && (
          <SubmissionDetails
            assignment={assignment}
            student={selectedStudent}
            onClose={() => setSelectedStudent(null)}
          />
        )}
      </Modal>
    </Card>
  );
}

function SubmissionDetails({
  assignment,
  student,
  onClose,
}: {
  assignment: CollegeAssignmentDto;
  student: CollegeAssignmentStudentDto;
  onClose: () => void;
}) {
  const submission = student.submission;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{student.name}</h2>
        <p className="text-sm text-slate-500">{student.email}</p>
        <p className="mt-1 text-xs text-slate-500">{assignment.title}</p>
      </div>
      {!submission ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          No submission has been recorded for this student.
        </p>
      ) : (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge tone={submission.status === 'graded' ? 'green' : 'blue'}>{submission.status}</Badge>
            <span className="text-xs text-slate-500">
              Submitted {formatDate(submission.submittedAt)}
            </span>
          </div>
          <p className="text-slate-700">
            Score: {submission.score === null ? 'Not graded' : `${submission.score} / ${assignment.maxScore}`}
          </p>
          {submission.responseUrl && (
            <a
              href={submission.responseUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
            >
              Open submitted work <ExternalLink size={13} />
            </a>
          )}
          {submission.notes && (
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">Student notes</p>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{submission.notes}</p>
            </div>
          )}
          {submission.feedback && (
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">Trainer feedback</p>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{submission.feedback}</p>
            </div>
          )}
        </div>
      )}
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}
