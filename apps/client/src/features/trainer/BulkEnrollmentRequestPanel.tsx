import { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle, Download, Loader2, Upload, Users } from 'lucide-react';
import type { BulkEnrollmentPreviewStatus, CourseDto } from '@forge-loom/shared-types';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { useConfirmBulkEnrollmentRequests, usePreviewBulkEnrollmentRequests } from './hooks';

const STATUS_LABELS: Record<BulkEnrollmentPreviewStatus, string> = {
  ready: 'Ready',
  invalid_email: 'Invalid email',
  duplicate: 'Duplicate',
  unknown_student: 'Student not found',
  inactive_student: 'Inactive student',
  not_student: 'Not a student',
  wrong_college: 'Different college',
  already_enrolled: 'Already enrolled',
  existing_request: 'Existing request',
};

const STATUS_TONES: Record<BulkEnrollmentPreviewStatus, 'green' | 'amber' | 'red' | 'slate'> = {
  ready: 'green',
  invalid_email: 'red',
  duplicate: 'amber',
  unknown_student: 'red',
  inactive_student: 'amber',
  not_student: 'red',
  wrong_college: 'amber',
  already_enrolled: 'slate',
  existing_request: 'slate',
};

export function BulkEnrollmentRequestPanel({ courses }: { courses: CourseDto[] }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const preview = usePreviewBulkEnrollmentRequests();
  const confirm = useConfirmBulkEnrollmentRequests();
  const [courseId, setCourseId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  const readyRows = useMemo(
    () => preview.data?.rows.filter((row) => row.status === 'ready') ?? [],
    [preview.data]
  );

  function resetForCourseChange(nextCourseId: string) {
    setCourseId(nextCourseId);
    setSelectedStudentIds([]);
    preview.reset();
    confirm.reset();
  }

  function resetForFileChange(nextFile: File | null) {
    setFile(nextFile);
    setSelectedStudentIds([]);
    preview.reset();
    confirm.reset();
  }

  function handlePreview() {
    if (!courseId || !file) return;
    confirm.reset();
    preview.mutate(
      { courseId, file },
      {
        onSuccess: (data) => {
          setSelectedStudentIds(
            data.rows
              .filter((row) => row.status === 'ready' && row.studentId)
              .map((row) => row.studentId as string)
          );
        },
      }
    );
  }

  function toggleStudent(studentId: string) {
    setSelectedStudentIds((current) =>
      current.includes(studentId)
        ? current.filter((id) => id !== studentId)
        : [...current, studentId]
    );
  }

  function toggleAll() {
    const readyIds = readyRows
      .map((row) => row.studentId)
      .filter((id): id is string => Boolean(id));
    setSelectedStudentIds((current) => (current.length === readyIds.length ? [] : readyIds));
  }

  function handleConfirm() {
    if (!courseId || selectedStudentIds.length === 0) return;
    confirm.mutate({ courseId, studentIds: selectedStudentIds });
  }

  function downloadTemplate() {
    const blob = new Blob(['studentEmail\n'], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'student-enrollment-template.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const readyIds = readyRows.map((row) => row.studentId).filter((id): id is string => Boolean(id));
  const allReadySelected = readyIds.length > 0 && selectedStudentIds.length === readyIds.length;

  return (
    <Card>
      <div className="mb-4">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Users size={18} />
          Bulk Student Enrollment Requests
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Upload a CSV, review eligible students, and create multiple pending requests for College
          Admin approval.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="bulk-enrollment-course"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Select Course
          </label>
          <select
            id="bulk-enrollment-course"
            value={courseId}
            onChange={(event) => resetForCourseChange(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">Choose a published course</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="bulk-enrollment-csv"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Student CSV
          </label>
          <input
            ref={fileInputRef}
            id="bulk-enrollment-csv"
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => {
              const selectedFile = event.target.files?.[0] ?? null;
              event.target.value = '';
              resetForFileChange(selectedFile);
            }}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
          />
          <p className="mt-1 text-xs text-slate-400">
            Required header: studentEmail. Maximum 500 rows.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" type="button" onClick={downloadTemplate}>
          <Download size={15} />
          Download template
        </Button>
        <Button
          type="button"
          onClick={handlePreview}
          disabled={!courseId || !file || preview.isPending}
        >
          {preview.isPending ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Upload size={15} />
          )}
          {preview.isPending ? 'Validating…' : 'Upload and preview'}
        </Button>
      </div>

      {preview.isError && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          <span>
            {preview.error instanceof Error
              ? preview.error.message
              : 'The CSV could not be validated.'}
          </span>
        </div>
      )}

      {preview.data && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Badge tone="blue">{preview.data.summary.total} rows</Badge>
              <Badge tone="green">{preview.data.summary.ready} ready</Badge>
              <Badge tone="amber">{preview.data.summary.skipped} skipped</Badge>
            </div>
            {readyRows.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={allReadySelected}
                  onChange={toggleAll}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Select all ready
              </label>
            )}
          </div>

          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="w-12 px-3 py-2.5"></th>
                  <th className="px-3 py-2.5">Row</th>
                  <th className="px-3 py-2.5">Student email</th>
                  <th className="px-3 py-2.5">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.data.rows.map((row) => {
                  const isReady = row.status === 'ready' && Boolean(row.studentId);
                  return (
                    <tr key={row.rowNumber}>
                      <td className="px-3 py-3">
                        {isReady && (
                          <input
                            type="checkbox"
                            checked={selectedStudentIds.includes(row.studentId as string)}
                            onChange={() => toggleStudent(row.studentId as string)}
                            aria-label={`Select ${row.email}`}
                            className="h-4 w-4 rounded border-slate-300"
                          />
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-500">{row.rowNumber}</td>
                      <td className="px-3 py-3 font-medium text-slate-800">
                        {row.email || 'Blank'}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <Badge tone={STATUS_TONES[row.status]}>{STATUS_LABELS[row.status]}</Badge>
                          {row.reason && (
                            <span className="text-xs text-slate-500">{row.reason}</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              {selectedStudentIds.length} ready student
              {selectedStudentIds.length === 1 ? '' : 's'} selected
            </p>
            <Button
              type="button"
              onClick={handleConfirm}
              disabled={selectedStudentIds.length === 0 || confirm.isPending}
            >
              {confirm.isPending ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <CheckCircle size={15} />
              )}
              {confirm.isPending ? 'Creating requests…' : 'Create selected requests'}
            </Button>
          </div>
        </div>
      )}

      {confirm.isError && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          <span>
            {confirm.error instanceof Error
              ? confirm.error.message
              : 'The requests could not be created.'}
          </span>
        </div>
      )}

      {confirm.data && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3">
          <p className="flex items-center gap-2 text-sm font-medium text-green-800">
            <CheckCircle size={16} />
            Bulk request creation completed
          </p>
          <p className="mt-1 text-xs text-green-700">
            {confirm.data.summary.created} created, {confirm.data.summary.reusedRejected} rejected
            requests reopened, {confirm.data.summary.skipped} skipped.
          </p>
        </div>
      )}
    </Card>
  );
}
