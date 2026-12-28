import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import type { CohortMemberImportRow } from '@forge-loom/shared-types';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { useAddBatchMembers, useBatch, useBatchOptions, useBatches, useImportBatchMembers } from '../../features/batches/api';
import { useCourseAdminEnrollment, useMyCourses } from '../../features/course-admin/hooks';

interface PreviewRow { row: number; name: string; email: string; error?: string }

export function StudentEnrollmentPage() {
  const { data: courses = [], isLoading: coursesLoading } = useMyCourses();
  const [courseId, setCourseId] = useState('');
  const { data: batches = [], isLoading: batchesLoading } = useBatches(courseId ? { courseId } : {});
  const [batchId, setBatchId] = useState('');
  const selectedBatch = batches.find((batch) => batch.id === batchId);
  const [collegeId, setCollegeId] = useState('');
  const { data: batch } = useBatch(batchId || null);
  const enrollmentCollegeId = selectedBatch?.collegeId ?? collegeId;
  const { data: options } = useBatchOptions(enrollmentCollegeId || undefined, Boolean(courseId));
  const addMembers = useAddBatchMembers(batchId);
  const importMembers = useImportBatchMembers(batchId);
  const enrollCourseStudents = useCourseAdminEnrollment();
  const [search, setSearch] = useState('');
  const [studentId, setStudentId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [setupLinks, setSetupLinks] = useState<{ name: string; email: string; setupUrl: string }[]>([]);

  const existing = useMemo(() => {
    const members = new Set(batch?.members.map((member) => member.studentId) ?? []);
    return (options?.students ?? []).filter((student) => !members.has(student.id));
  }, [batch?.members, options?.students]);
  const matches = existing.filter((student) =>
    `${student.name} ${student.email} ${student.id}`.toLowerCase().includes(search.trim().toLowerCase())
  ).slice(0, 20);

  if (coursesLoading) return <PageLoading />;

  async function enrollExisting() {
    if (!studentId) return;
    setError(''); setMessage('');
    try {
      const result = batchId
        ? await addMembers.mutateAsync([studentId])
        : await enrollCourseStudents.mutateAsync({ courseId, collegeId, studentIds: [studentId] });
      setMessage(result.added ? batchId ? 'Student enrolled and batch dashboards updated.' : 'Student enrolled in the course.' : 'Student was already enrolled in this course.');
      setStudentId(''); setSearch('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not enroll this student.'); }
  }

  async function createAndEnroll() {
    if (!name.trim() || !email.trim()) return;
    setError(''); setMessage('');
    try {
      const row = { name: name.trim(), email: email.trim() };
      const result = batchId
        ? await importMembers.mutateAsync({ rows: [row], createMissing: true })
        : await enrollCourseStudents.mutateAsync({ courseId, collegeId, rows: [row], createMissing: true });
      setMessage(result.added ? `Account created and ${email.trim()} enrolled.` : result.invalid[0]?.reason ?? 'The student could not be enrolled.');
      setSetupLinks(result.created.flatMap((created) => created.setupUrl ? [{ name: created.name, email: created.email, setupUrl: created.setupUrl }] : []));
      setName(''); setEmail('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create this student.'); }
  }

  async function readSpreadsheet(file: File) {
    setError(''); setMessage('');
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0] ?? ''];
      if (!firstSheet) { setError('The spreadsheet has no worksheets.'); return; }
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
      const rows: PreviewRow[] = raw.map((item, index) => {
        const normalized = Object.fromEntries(Object.entries(item).map(([key, value]) => [key.trim().toLowerCase(), String(value).trim()]));
        return { row: index + 2, name: normalized.name ?? '', email: (normalized.email ?? normalized.studentemail ?? '').toLowerCase() };
      });
      const counts = new Map<string, number>();
      rows.forEach((row) => { if (row.email) counts.set(row.email, (counts.get(row.email) ?? 0) + 1); });
      const prepared = rows.map((row) => ({ ...row, error: !row.email ? 'Email is required' : !/^\S+@\S+\.\S+$/.test(row.email) ? 'Invalid email' : (counts.get(row.email) ?? 0) > 1 ? 'Duplicate email in file' : !row.name ? 'Name is required for account creation' : undefined }));
      setPreview(prepared);
    } catch { setError('Could not read this CSV or Excel file. Use columns named name and email.'); }
  }

  async function confirmImport() {
    if (!preview) return;
    setError(''); setMessage('');
    try {
      const rows: CohortMemberImportRow[] = preview.filter((row) => !row.error).map(({ name: rowName, email: rowEmail }) => ({ name: rowName, email: rowEmail }));
      const result = batchId
        ? await importMembers.mutateAsync({ rows, createMissing: true })
        : await enrollCourseStudents.mutateAsync({ courseId, collegeId, rows, createMissing: true });
      setSetupLinks(result.created.flatMap((created) => created.setupUrl ? [{ name: created.name, email: created.email, setupUrl: created.setupUrl }] : []));
      setMessage(`Import complete: ${result.added} enrolled, ${result.alreadyMembers} already in batch, ${preview.filter((row) => row.error).length + result.invalid.length + result.notFound.length} failed.`);
      const previewFailures = preview.filter((row) => row.error).map((row) => ({ row: row.row, value: row.email, reason: row.error! }));
      if (previewFailures.length || result.invalid.length || result.notFound.length) {
        const failures = [
          ...previewFailures,
          ...result.invalid.map((item) => ({ row: item.row, value: item.value, reason: item.reason })),
          ...result.notFound.map((value) => ({ row: '', value, reason: 'Student account not found' })),
        ];
        const sheet = XLSX.utils.json_to_sheet(failures);
        const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Errors');
        XLSX.writeFile(book, 'student-enrollment-errors.xlsx');
      }
      setPreview(null);
    } catch (err) { setError(err instanceof Error ? err.message : 'Bulk enrollment failed.'); }
  }

  function downloadPreviewErrors() {
    if (!preview) return;
    const failures = preview.filter((row) => row.error).map((row) => ({ row: row.row, value: row.email, reason: row.error }));
    if (!failures.length) return;
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(failures), 'Errors');
    XLSX.writeFile(book, 'student-enrollment-errors.xlsx');
  }

  return <div className="space-y-5">
    <PageHeader title="Student Enrollment" subtitle="Enroll students into a course batch and keep student, trainer, mentor and college views in sync." />
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
    {setupLinks.length > 0 && <Card><h2 className="mb-2 font-semibold text-slate-900">Student password setup links</h2><p className="mb-3 text-xs text-slate-500">Share each one-time link with the student. Links expire after seven days and are invalid after use.</p><ul className="space-y-2">{setupLinks.map((item) => <li key={item.email} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm"><span>{item.name} · {item.email}</span><button type="button" className="text-xs font-medium text-blue-700 underline" onClick={() => void navigator.clipboard.writeText(item.setupUrl)}>Copy one-time setup link</button></li>)}</ul></Card>}
    <Card className="space-y-3">
      <h2 className="font-semibold text-slate-900">Select course and optional batch</h2>
      <div className="grid gap-3 md:grid-cols-2">
        <select aria-label="Course" className="rounded-lg border border-slate-300 p-2 text-sm" value={courseId} onChange={(event) => { setCourseId(event.target.value); setBatchId(''); }}>
          <option value="">Choose course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
        </select>
        <select aria-label="Batch" className="rounded-lg border border-slate-300 p-2 text-sm" value={batchId} disabled={!courseId || batchesLoading} onChange={(event) => setBatchId(event.target.value)}>
          <option value="">Continue without a batch</option>{batches.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.collegeName ?? 'College'}</option>)}
        </select>
      </div>
      {courseId && !batchesLoading && batches.length === 0 && <p className="text-xs text-slate-500">No batches available. You can continue enrollment without a batch.</p>}
      {courseId && !batchId && batches.length > 0 && <p className="text-xs text-slate-500">You can select a batch or continue without one.</p>}
      {courseId && !batchId && <select aria-label="College" className="w-full rounded-lg border border-slate-300 p-2 text-sm md:max-w-md" value={collegeId} onChange={(event) => { setCollegeId(event.target.value); setStudentId(''); setSearch(''); }}>
        <option value="">Choose college for course enrollment</option>{(options?.colleges ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>}
      {!courses.length && <p className="text-sm text-slate-500">Create a course before enrolling students.</p>}
    </Card>
    {courseId && <>
      <Card className="space-y-3">
        <h2 className="font-semibold text-slate-900">Enroll existing student</h2>
        <input className="w-full rounded-lg border border-slate-300 p-2 text-sm" placeholder="Search by name, email or student ID" value={search} onChange={(event) => { setSearch(event.target.value); setStudentId(''); }} />
        <select aria-label="Existing student" className="w-full rounded-lg border border-slate-300 p-2 text-sm" value={studentId} onChange={(event) => setStudentId(event.target.value)}>
          <option value="">Select student</option>{matches.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.email} · {student.id}</option>)}
        </select>
        <Button disabled={!studentId || (!batchId && !collegeId) || addMembers.isPending || enrollCourseStudents.isPending} onClick={() => void enrollExisting()}>{addMembers.isPending || enrollCourseStudents.isPending ? 'Enrolling…' : 'Enroll student'}</Button>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold text-slate-900">Create student and enroll</h2>
        <p className="text-xs text-slate-500">{batchId ? `The account is created for ${selectedBatch?.collegeName ?? 'the batch college'} and enrolled in this batch.` : 'The account is created for the selected college and enrolled in this course.'}</p>
        <div className="grid gap-3 md:grid-cols-2"><input className="rounded-lg border border-slate-300 p-2 text-sm" placeholder="Student name" value={name} onChange={(event) => setName(event.target.value)} /><input className="rounded-lg border border-slate-300 p-2 text-sm" type="email" placeholder="Student email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
        <Button disabled={!name.trim() || !email.trim() || (!batchId && !collegeId) || importMembers.isPending || enrollCourseStudents.isPending} onClick={() => void createAndEnroll()}>{importMembers.isPending || enrollCourseStudents.isPending ? 'Creating…' : 'Create and enroll'}</Button>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold text-slate-900">Bulk enrollment</h2>
        <p className="text-xs text-slate-500">Upload CSV or Excel with name and email columns. New student accounts are created for {batchId ? 'this batch’s college' : 'the selected college'}.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => { const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['name', 'email'], ['Sample Student', 'student@example.com']]), 'Students'); XLSX.writeFile(book, 'student-enrollment-template.csv'); }}>CSV template</Button>
          <Button variant="secondary" onClick={() => { const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['name', 'email'], ['Sample Student', 'student@example.com']]), 'Students'); XLSX.writeFile(book, 'student-enrollment-template.xlsx'); }}>Excel template</Button>
          <input aria-label="Enrollment spreadsheet" type="file" accept=".csv,.xlsx,.xls" onChange={(event) => { const file = event.target.files?.[0]; if (file) void readSpreadsheet(file); }} />
        </div>
        {preview && <>
          <p className="text-sm font-medium">Preview: {preview.length} rows · {preview.filter((row) => row.error).length} need correction</p>
          <div className="max-h-64 overflow-auto rounded-lg border border-slate-200"><table className="w-full text-left text-xs"><thead><tr className="bg-slate-50"><th className="p-2">Row</th><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Validation</th></tr></thead><tbody>{preview.map((row) => <tr key={`${row.row}-${row.email}`} className="border-t"><td className="p-2">{row.row}</td><td className="p-2">{row.name}</td><td className="p-2">{row.email}</td><td className="p-2 text-red-600">{row.error ?? 'Ready'}</td></tr>)}</tbody></table></div>
          <div className="flex flex-wrap gap-2"><Button disabled={(!batchId && !collegeId) || importMembers.isPending || enrollCourseStudents.isPending || preview.every((row) => row.error)} onClick={() => void confirmImport()}>{importMembers.isPending || enrollCourseStudents.isPending ? 'Importing…' : 'Confirm valid rows'}</Button>{preview.some((row) => row.error) && <Button type="button" variant="secondary" onClick={downloadPreviewErrors}>Download validation errors</Button>}</div>
        </>}
      </Card>
    </>}
  </div>;
}
