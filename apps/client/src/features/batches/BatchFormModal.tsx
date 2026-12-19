import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, FileSpreadsheet, Search, X } from 'lucide-react';
import type { CohortDto, CohortMemberImportRow, CohortMembershipResultDto } from '@forge-loom/shared-types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LABEL_CLASS, SELECT_CLASS, TEXTAREA_CLASS } from '../../components/ui/PageHeader';
import { apiRequest } from '../../lib/apiClient';
import {
  useAdminCourses,
  useBatchOptions,
  useColleges,
  useCreateBatch,
  usePeople,
  useUpdateBatch,
} from './api';
import { parseStudentSheet, downloadStudentTemplate } from './spreadsheet';
import { errorText } from './errorText';
import { ImportResultSummary } from './ImportResultSummary';

interface BatchFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Edit mode when given. */
  batch?: CohortDto | null;
  onSaved?: (batch: CohortDto) => void;
  courseAdminMode?: boolean;
}

function toDateInput(iso: string | undefined): string {
  return iso ? iso.slice(0, 10) : '';
}

/** Shared batch form; Course Admins receive only their owned-course options. */
export function BatchFormModal({
  open,
  onClose,
  batch,
  onSaved,
  courseAdminMode = false,
}: BatchFormModalProps) {
  const isEdit = Boolean(batch);
  const { data: adminColleges = [] } = useColleges(open && !courseAdminMode);
  const { data: adminCourses = [] } = useAdminCourses(open && !courseAdminMode);
  const { data: adminTrainers = [] } = usePeople('trainer', open && !courseAdminMode);
  const { data: adminMentors = [] } = usePeople('mentor', open && !courseAdminMode);
  const { data: adminStudents = [] } = usePeople(
    'student',
    open && !isEdit && !courseAdminMode
  );

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [trainerId, setTrainerId] = useState('');
  const [mentorId, setMentorId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<'active' | 'archived'>('active');
  const [studentQuery, setStudentQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sheetRows, setSheetRows] = useState<CohortMemberImportRow[]>([]);
  const [sheetName, setSheetName] = useState('');
  const [createMissing, setCreateMissing] = useState(true);
  const [error, setError] = useState('');
  const [importResult, setImportResult] = useState<CohortMembershipResultDto | null>(null);
  const { data: courseAdminOptions, error: optionsError } = useBatchOptions(
    collegeId || undefined,
    open && courseAdminMode
  );
  const createBatch = useCreateBatch();
  const updateBatch = useUpdateBatch();

  const colleges = courseAdminMode ? courseAdminOptions?.colleges ?? [] : adminColleges;
  const courses = courseAdminMode ? courseAdminOptions?.courses ?? [] : adminCourses;
  const trainers = courseAdminMode ? courseAdminOptions?.trainers ?? [] : adminTrainers;
  const mentors = courseAdminMode ? courseAdminOptions?.mentors ?? [] : adminMentors;
  const activeCourses = courses.filter((course) => course.status !== 'archived');
  const collegeTrainers = courseAdminMode
    ? trainers
    : adminTrainers.filter((trainer) => trainer.status !== 'suspended');
  const collegeMentors = courseAdminMode
    ? mentors
    : adminMentors.filter((mentor) => mentor.status !== 'suspended');
  const collegeStudents = useMemo(() => {
    if (courseAdminMode) return courseAdminOptions?.students ?? [];
    return adminStudents.filter(
      (student) =>
        student.status !== 'suspended' && (!collegeId || student.collegeId === collegeId)
    );
  }, [courseAdminMode, courseAdminOptions?.students, adminStudents, collegeId]);
  const q = studentQuery.trim().toLowerCase();
  const visibleStudents = collegeStudents
    .filter((s) => !q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q))
    .slice(0, 50);

  useEffect(() => {
    if (!open) return;
    setName(batch?.name ?? '');
    setDescription(batch?.description ?? '');
    setCollegeId(batch?.collegeId ?? '');
    setCourseId(batch?.course?.id ?? '');
    setTrainerId(batch?.trainer?.id ?? '');
    setMentorId(batch?.mentor?.id ?? '');
    setStartDate(toDateInput(batch?.startDate));
    setEndDate(toDateInput(batch?.endDate));
    setStatus(batch?.status ?? 'active');
    setSelected(new Set());
    setStudentQuery('');
    setSheetRows([]);
    setSheetName('');
    setError('');
    setImportResult(null);
  }, [open, batch]);

  // Default the college to the only one when there is just one.
  useEffect(() => {
    if (open && !collegeId && colleges.length === 1 && colleges[0]) setCollegeId(colleges[0].id);
  }, [open, collegeId, colleges]);

  function toggleStudent(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSheet(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const parsed = await parseStudentSheet(file);
      if (parsed.rows.length === 0) {
        setError('No rows with an email column were found in that sheet.');
        return;
      }
      setSheetRows(parsed.rows);
      setSheetName(`${file.name} · ${parsed.rows.length} students${parsed.skipped ? ` (${parsed.skipped} rows without email skipped)` : ''}`);
    } catch {
      setError("That file couldn't be read. Upload an .xlsx, .xls or .csv file.");
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('Enter a batch name.');
    if (!collegeId) return setError('Select a college.');
    if (!startDate || !endDate) return setError('Select the start and end dates.');
    if (endDate < startDate) return setError('End date must be on or after the start date.');
    if (courseAdminMode && !courseId) return setError('Select a course you manage.');
    if (!batch && status === 'archived' && (selected.size > 0 || sheetRows.length > 0)) {
      return setError('Create the batch as active before adding students.');
    }

    try {
      let saved: CohortDto;
      if (batch) {
        saved = await updateBatch.mutateAsync({
          id: batch.id,
          name: name.trim(),
          description: description.trim() || null,
          collegeId,
          courseId: courseId || null,
          trainerId: trainerId || null,
          mentorId: mentorId || null,
          startDate,
          endDate,
          status,
        });
      } else {
        saved = await createBatch.mutateAsync({
          name: name.trim(),
          description: description.trim() || null,
          collegeId,
          courseId: courseId || null,
          trainerId: trainerId || null,
          mentorId: mentorId || null,
          startDate,
          endDate,
          status,
          studentIds: [...selected],
        });
        if (sheetRows.length > 0) {
          const { result } = await apiRequest<{ result: CohortMembershipResultDto }>(
            `/api/cohorts/${saved.id}/members/import`,
            { method: 'POST', body: { rows: sheetRows, createMissing } }
          );
          onSaved?.(saved);
          setImportResult(result);
          return; // keep the modal open to show created accounts / problems
        }
      }
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(errorText(err, "The batch couldn't be saved. Please try again."));
    }
  }

  const saving = createBatch.isPending || updateBatch.isPending;

  if (importResult) {
    return (
      <Modal open={open} onClose={onClose} size="lg">
        <h2 className="text-lg font-semibold text-slate-900">Batch created</h2>
        <p className="mb-4 text-sm text-slate-500">Students from the sheet were processed.</p>
        <ImportResultSummary result={importResult} />
        <div className="mt-5 flex justify-end">
          <Button onClick={onClose}>Done</Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {isEdit ? 'Edit Batch' : 'Create New Batch'}
            </h2>
            <p className="text-sm text-slate-500">
              {isEdit
                ? 'Change the batch details and assignments.'
                  : 'Link a college, course, trainer, mentor and students.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {courseAdminMode && optionsError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorText(optionsError, "Eligible courses and people couldn't be loaded.")}
          </p>
        )}

        <div>
          <label className={LABEL_CLASS} htmlFor="batch-name">Batch name</label>
          <Input id="batch-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="AIML Batch 01" maxLength={120} />
        </div>

        <div>
          <label className={LABEL_CLASS} htmlFor="batch-college">College</label>
          <select id="batch-college" className={SELECT_CLASS} value={collegeId} onChange={(e) => { setCollegeId(e.target.value); setSelected(new Set()); }}>
            <option value="">Select college</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className={LABEL_CLASS} htmlFor="batch-course">Assign course</label>
          <select id="batch-course" className={SELECT_CLASS} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            {!courseAdminMode && <option value="">No course yet</option>}
            {activeCourses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}{c.status === 'draft' ? ' (draft)' : ''}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-slate-500">Students in the batch are enrolled in this course automatically.</p>
        </div>

        <div>
          <label className={LABEL_CLASS} htmlFor="batch-status">Batch status</label>
          <select
            id="batch-status"
            className={SELECT_CLASS}
            value={status}
            onChange={(e) => setStatus(e.target.value as 'active' | 'archived')}
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASS} htmlFor="batch-start">Start date</label>
            <Input id="batch-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="batch-end">End date</label>
            <Input id="batch-end" type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASS} htmlFor="batch-trainer">Assign trainer</label>
            <select id="batch-trainer" className={SELECT_CLASS} value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
              <option value="">Select trainer</option>
              {collegeTrainers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}{'collegeName' in t && t.collegeName ? ` · ${t.collegeName}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="batch-mentor">Assign mentor</label>
            <select id="batch-mentor" className={SELECT_CLASS} value={mentorId} onChange={(e) => setMentorId(e.target.value)}>
              <option value="">Select mentor</option>
              {collegeMentors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}{'collegeName' in m && m.collegeName ? ` · ${m.collegeName}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className={LABEL_CLASS} htmlFor="batch-description">Description (optional)</label>
          <textarea id="batch-description" rows={2} className={TEXTAREA_CLASS} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
        </div>

        {!isEdit && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className={LABEL_CLASS}>Enroll students</span>
              <span className="text-xs text-slate-500">{selected.size} selected</span>
            </div>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input className="pl-9" placeholder={collegeId ? 'Search by name or email address' : 'Select a college first'} value={studentQuery} onChange={(e) => setStudentQuery(e.target.value)} disabled={!collegeId} />
            </div>
            {collegeId && (
              <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-100">
                {visibleStudents.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">No students found at this college.</p>
                ) : (
                  visibleStudents.map((s) => {
                    const checked = selected.has(s.id);
                    return (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => toggleStudent(s.id)}
                        className="flex w-full items-center gap-3 border-b border-slate-50 px-3 py-2 text-left last:border-0 hover:bg-slate-50"
                      >
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'}`}>
                          {checked && <Check size={12} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-800">{s.name}</span>
                          <span className="block truncate text-xs text-slate-500">{s.email}</span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            <div className="rounded-lg border border-dashed border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <FileSpreadsheet size={15} /> Bulk import students via Excel / CSV (optional)
                </span>
                <button type="button" onClick={() => void downloadStudentTemplate()} className="text-xs font-medium text-blue-600 hover:underline">
                  Download template
                </button>
              </div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium"
                onChange={(e) => void handleSheet(e.target.files?.[0])}
              />
              {sheetName && <p className="mt-1 text-xs text-emerald-700">{sheetName}</p>}
              {sheetRows.length > 0 && (
                <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                  <input type="checkbox" checked={createMissing} onChange={(e) => setCreateMissing(e.target.checked)} />
                  Create student accounts for emails that are not registered yet
                </label>
              )}
            </div>
          </div>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Batch'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
