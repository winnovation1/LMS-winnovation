import { useEffect, useState, type FormEvent } from 'react';
import { ClipboardCheck, ExternalLink, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import type { AssessmentSubmissionDto, CohortDto, ManagedAssessmentDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { Tabs } from '../../components/ui/Tabs';
import { EmptyState, LABEL_CLASS, SELECT_CLASS, TEXTAREA_CLASS } from '../../components/ui/PageHeader';
import { exportRowsToExcel } from '../../lib/attendanceImport';
import { useCourseSessions } from '../trainer/hooks';
import {
  useAssessmentSubmissions,
  useCreateAssessmentFor,
  useDeleteAssessment,
  useGradeSubmission,
  useManagedAssessments,
  useUpdateAssessment,
  useUploadFile,
} from './api';
import { errorText } from './errorText';
import { formatDate } from './format';

type Filter = 'all' | 'pending' | 'upcoming';

interface AssessmentsManagerProps {
  courses: { id: string; title: string }[];
  batches: CohortDto[];
  /** Open the grading view of this assessment on load (e.g. from the dashboard). */
  focusId?: string | null;
  initialFilter?: Filter;
  typeFilter?: 'assignment';
  classOnly?: boolean;
  submissionsOnly?: boolean;
}

export function AssessmentsManager({ courses, batches, focusId, initialFilter = 'all', typeFilter, classOnly = false, submissionsOnly = false }: AssessmentsManagerProps) {
  const { data: assessments = [], isLoading } = useManagedAssessments();
  const deleteAssessment = useDeleteAssessment();
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [courseFilter, setCourseFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedAssessmentDto | null>(null);
  const [grading, setGrading] = useState<ManagedAssessmentDto | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    if (focusId && assessments.length) {
      const found = assessments.find((a) => a.id === focusId);
      if (found) setGrading(found);
    }
  }, [focusId, assessments]);

  const now = new Date();
  const visible = assessments.filter(
    (a) =>
      (!courseFilter || a.courseId === courseFilter) &&
      (!typeFilter || a.type === typeFilter) &&
      (!classOnly || Boolean(a.courseSessionId)) &&
      (!submissionsOnly || a.submittedCount > 0) &&
      (filter === 'all' ||
        (filter === 'pending' && a.pendingGradingCount > 0) ||
        (filter === 'upcoming' && new Date(a.dueDate ?? a.scheduledDate) >= now))
  );
  const pendingTotal = assessments.reduce((sum, a) => sum + a.pendingGradingCount, 0);

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><ClipboardCheck size={17} /> Assignments & assessments</h2>
          <p className="text-xs text-slate-500">{pendingTotal} submission(s) waiting for grading</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select className={`${SELECT_CLASS} w-auto`} value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)}>
            <option value="">All courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <Button onClick={() => { setEditing(null); setFormOpen(true); }} disabled={courses.length === 0}><Plus size={16} /> New assessment</Button>
        </div>
      </div>

      <Tabs<Filter>
        tabs={[
          { value: 'all', label: `All (${assessments.length})` },
          { value: 'pending', label: `Needs grading (${assessments.filter((a) => a.pendingGradingCount > 0).length})` },
          { value: 'upcoming', label: 'Open / upcoming' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mt-3">
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : visible.length === 0 ? (
          <EmptyState icon={<ClipboardCheck size={26} />} title={assessments.length === 0 ? 'No assessments yet' : 'Nothing here'} description={assessments.length === 0 ? 'Create an assignment, quiz or exam for a course or a single batch.' : undefined} />
        ) : (
          <div className="divide-y divide-slate-100">
            {visible.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-slate-800">{a.title}</p>
                    <Badge tone="amber">{a.type}</Badge>
                    {a.cohortName && <Badge tone="purple">{a.cohortName}</Badge>}
                    {a.courseSessionId && (
                      <Badge tone="blue">{a.courseSessionTitle || `Day ${a.courseSessionDayNumber}`}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {a.courseTitle} · {a.dueDate ? `due ${formatDate(a.dueDate)}` : `on ${formatDate(a.scheduledDate)}`} · max {a.maxScore}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <span title="Submitted / eligible">{a.submittedCount}/{a.eligibleCount} submitted</span>
                  {a.pendingGradingCount > 0 ? <Badge tone="red">{a.pendingGradingCount} to grade</Badge> : a.submittedCount > 0 ? <Badge tone="green">All graded</Badge> : null}
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={() => setGrading(a)}>
                    {a.courseSessionId && a.type === 'quiz' ? 'Quiz results' : 'Submissions'}
                  </Button>
                  {!a.locked && (
                    <>
                      <button type="button" title="Edit" onClick={() => { setEditing(a); setFormOpen(true); }} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><Pencil size={14} /></button>
                      <button
                        type="button"
                        title="Delete"
                        disabled={deleteAssessment.isPending}
                        onClick={() => {
                          if (!window.confirm(`Delete "${a.title}" and its ${a.submittedCount} submission(s)?`)) return;
                          setError('');
                          deleteAssessment.mutate(a.id, { onError: (err) => setError(errorText(err, "Couldn't delete it.")) });
                        }}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <AssessmentFormModal open={formOpen} onClose={() => setFormOpen(false)} courses={courses} batches={batches} assessment={editing} />
      <SubmissionsModal assessment={grading} onClose={() => setGrading(null)} />
    </Card>
  );
}

function toInputDate(iso: string | null | undefined) {
  return iso ? iso.slice(0, 10) : '';
}

interface QuizQuestionForm {
  prompt: string;
  options: string[];
  correctOption: number;
}

function emptyQuizQuestions(): QuizQuestionForm[] {
  return Array.from({ length: 5 }, () => ({
    prompt: '',
    options: ['', '', '', ''],
    correctOption: 0,
  }));
}

function AssessmentFormModal({
  open,
  onClose,
  courses,
  batches,
  assessment,
}: {
  open: boolean;
  onClose: () => void;
  courses: { id: string; title: string }[];
  batches: CohortDto[];
  assessment: ManagedAssessmentDto | null;
}) {
  const create = useCreateAssessmentFor();
  const update = useUpdateAssessment();
  const upload = useUploadFile();
  const [form, setForm] = useState({ courseId: '', cohortId: '', sessionId: '', topic: '', title: '', type: 'assignment' as 'quiz' | 'exam' | 'assignment', scheduledDate: '', dueDate: '', maxScore: '100', instructions: '', attachmentUrl: '' });
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestionForm[]>(emptyQuizQuestions);
  const [error, setError] = useState('');
  const { data: courseSessions = [] } = useCourseSessions(form.courseId || undefined);

  useEffect(() => {
    if (!open) return;
    setError('');
    const today = new Date().toISOString().slice(0, 10);
    setForm({
      courseId: assessment?.courseId ?? (courses.length === 1 ? (courses[0]?.id ?? '') : ''),
      cohortId: assessment?.cohortId ?? '',
      sessionId: assessment?.sessionId ?? '',
      topic: assessment?.topic ?? '',
      title: assessment?.title ?? '',
      type: assessment?.type ?? 'assignment',
      scheduledDate: toInputDate(assessment?.scheduledDate) || today,
      dueDate: toInputDate(assessment?.dueDate),
      maxScore: String(assessment?.maxScore ?? 100),
      instructions: assessment?.instructions ?? '',
      attachmentUrl: assessment?.attachmentUrl ?? '',
    });
    setQuizQuestions(
      assessment?.quizQuestions?.map((q) => ({
        prompt: q.prompt,
        options: [...q.options],
        correctOption: q.correctOption ?? 0,
      })) ?? emptyQuizQuestions()
    );
    // Reset only when the modal opens or switches assessment — not when the
    // parent re-renders with a new courses array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, assessment]);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const courseBatches = batches.filter((b) => b.course?.id === form.courseId);

  async function attach(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const uploaded = await upload.mutateAsync({ file, folder: 'assessments' });
      setForm((f) => ({ ...f, attachmentUrl: uploaded.url }));
    } catch (err) {
      setError(errorText(err, "The file couldn't be uploaded."));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const maxScore = Number(form.maxScore);
    if (!form.courseId) return setError('Select a course.');
    if (form.title.trim().length < 2) return setError('Enter a title.');
    if (!form.scheduledDate) return setError('Select the start date.');
    if (form.type === 'assignment' && !form.sessionId) return setError('Select the class/session for this assignment.');
    if (form.type === 'assignment' && !form.topic.trim()) return setError('Enter the assignment topic.');
    if (form.dueDate && form.dueDate < form.scheduledDate) return setError('Due date must be on or after the start date.');
    if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > 1000) return setError('Max score must be a whole number from 1 to 1000.');
    if (form.attachmentUrl && !/^https?:\/\//i.test(form.attachmentUrl)) return setError('Attachment must be a full https:// link.');
    if (
      form.type === 'quiz' &&
      quizQuestions.some((q) => !q.prompt.trim() || q.options.some((option) => !option.trim()))
    ) return setError('Complete all five questions and their four choices.');

    const payload = {
      title: form.title.trim(),
      type: form.type,
      sessionId: form.sessionId || null,
      topic: form.topic.trim() || null,
      scheduledDate: new Date(form.scheduledDate).toISOString(),
      dueDate: form.dueDate ? new Date(`${form.dueDate}T23:59:00`).toISOString() : null,
      maxScore,
      instructions: form.instructions.trim() || null,
      attachmentUrl: form.attachmentUrl.trim() || null,
      quizQuestions: form.type === 'quiz' ? quizQuestions : null,
    };
    try {
      if (assessment) await update.mutateAsync({ id: assessment.id, ...payload });
      else await create.mutateAsync({ courseId: form.courseId, cohortId: form.cohortId || null, ...payload });
      onClose();
    } catch (err) {
      setError(errorText(err, "Couldn't save the assessment."));
    }
  }

  const busy = create.isPending || update.isPending;

  return (
    <Modal open={open} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <h2 className="text-lg font-semibold text-slate-900">{assessment ? 'Edit assessment' : 'New assessment'}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASS}>Course</label>
            <select className={SELECT_CLASS} value={form.courseId} onChange={(e) => setForm((f) => ({ ...f, courseId: e.target.value, cohortId: '' }))} disabled={Boolean(assessment)}>
              <option value="">Select course</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>For</label>
            <select className={SELECT_CLASS} value={form.cohortId} onChange={set('cohortId')} disabled={Boolean(assessment) || !form.courseId}>
              <option value="">All students of the course</option>
              {courseBatches.map((b) => <option key={b.id} value={b.id}>Batch: {b.name}</option>)}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className={LABEL_CLASS}>Title</label>
            <Input value={form.title} onChange={set('title')} maxLength={160} placeholder="Assignment 1 — Data cleaning" />
          </div>
          <div>
            <label className={LABEL_CLASS}>Type</label>
            <select className={SELECT_CLASS} value={form.type} onChange={set('type')}>
              <option value="assignment">Assignment</option>
              <option value="quiz">Quiz</option>
              <option value="exam">Exam</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className={LABEL_CLASS}>Opens on</label>
            <Input type="date" value={form.scheduledDate} onChange={set('scheduledDate')} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Due date</label>
            <Input type="date" value={form.dueDate} min={form.scheduledDate || undefined} onChange={set('dueDate')} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Max score</label>
            <Input type="number" min={1} max={1000} value={form.maxScore} onChange={set('maxScore')} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASS}>Class / session</label>
            <select
              className={SELECT_CLASS}
              value={form.sessionId}
              onChange={(e) => {
                const session = courseSessions.find((item) => item.id === e.target.value);
                setForm((f) => ({ ...f, sessionId: e.target.value, topic: session?.topic ?? f.topic }));
              }}
              disabled={Boolean(assessment) || !form.courseId}
            >
              <option value="">Select a class</option>
              {courseSessions.map((session) => (
                <option key={session.id} value={session.id}>
                  Day {session.dayNumber} · {new Date(session.scheduledDate).toLocaleDateString()}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>Topic</label>
            <Input value={form.topic} onChange={set('topic')} maxLength={160} placeholder="e.g. Data cleaning" />
          </div>
        </div>
        <div>
          <label className={LABEL_CLASS}>Instructions</label>
          <textarea rows={3} className={TEXTAREA_CLASS} value={form.instructions} onChange={set('instructions')} maxLength={5000} />
        </div>
        {form.type === 'quiz' && (
          <div className="space-y-3 rounded-lg border border-slate-200 p-3">
            <p className="text-sm font-semibold text-slate-800">Five questions · four choices each · choose the correct answer</p>
            {quizQuestions.map((question, questionIndex) => (
              <fieldset key={questionIndex} className="space-y-2 border-t border-slate-100 pt-3">
                <legend className="text-xs font-semibold text-slate-600">Question {questionIndex + 1}</legend>
                <Input
                  value={question.prompt}
                  onChange={(e) => setQuizQuestions((items) => items.map((item, index) => index === questionIndex ? { ...item, prompt: e.target.value } : item))}
                  maxLength={500}
                  placeholder="Question"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {question.options.map((option, optionIndex) => (
                    <label key={optionIndex} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`correct-${questionIndex}`}
                        checked={question.correctOption === optionIndex}
                        onChange={() => setQuizQuestions((items) => items.map((item, index) => index === questionIndex ? { ...item, correctOption: optionIndex } : item))}
                        aria-label={`Mark choice ${optionIndex + 1} correct`}
                      />
                      <Input
                        value={option}
                        onChange={(e) => setQuizQuestions((items) => items.map((item, index) => index === questionIndex ? { ...item, options: item.options.map((choice, choiceIndex) => choiceIndex === optionIndex ? e.target.value : choice) } : item))}
                        maxLength={240}
                        placeholder={`Choice ${optionIndex + 1}`}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        )}
        <div>
          <label className={LABEL_CLASS}>Supporting material / brief</label>
          <div className="flex gap-2">
            <Input value={form.attachmentUrl} onChange={set('attachmentUrl')} placeholder="https://… or upload a PDF" />
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload size={13} /> {upload.isPending ? 'Uploading…' : 'Upload'}
              <input type="file" className="hidden" accept={form.type === 'quiz' ? '.pdf,.png,.jpg,.jpeg' : '.pdf,.doc,.docx,.ppt,.pptx,.zip,.png,.jpg,.jpeg'} onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || upload.isPending}>
            {busy ? 'Publishing…' : assessment ? 'Save' : form.type === 'quiz' ? 'Publish Five Quiz' : form.type === 'assignment' ? 'Publish Assignment' : 'Publish Exam'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function SubmissionsModal({ assessment, onClose }: { assessment: ManagedAssessmentDto | null; onClose: () => void }) {
  const { data: submissions = [], isLoading } = useAssessmentSubmissions(assessment?.id ?? null);
  const [gradingRow, setGradingRow] = useState<AssessmentSubmissionDto | null>(null);

  return (
    <Modal open={Boolean(assessment)} onClose={onClose} size="xl">
      {assessment && (
        <div>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{assessment.title}</h2>
              <p className="text-sm text-slate-500">
                {assessment.courseTitle}{assessment.courseSessionTitle ? ` · ${assessment.courseSessionTitle}` : ''}{assessment.cohortName ? ` · ${assessment.cohortName}` : ''} · max score {assessment.maxScore}
              </p>
            </div>
            <Button
              variant="secondary"
              disabled={submissions.length === 0}
              onClick={() =>
                void exportRowsToExcel(
                  submissions.map((s) => ({ name: s.studentName, email: s.studentEmail, submittedAt: formatDate(s.submittedAt), link: s.responseUrl ?? '', status: s.status, score: s.score ?? '', feedback: s.feedback ?? '' })),
                  'Submissions',
                  `${assessment.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-grades.xlsx`
                )
              }
            >
              Export grades
            </Button>
          </div>
          {isLoading ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : submissions.length === 0 ? (
            <EmptyState title="No submissions yet" description={`${assessment.eligibleCount} student(s) can submit.`} />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-100">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Submitted</th>
                    <th className="px-3 py-2">Response</th>
                    <th className="px-3 py-2">Score</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {submissions.map((s) => (
                    <tr key={s.id} className="align-top">
                      <td className="px-3 py-2">
                        <p className="font-medium text-slate-800">{s.studentName}</p>
                        <p className="text-xs text-slate-500">{s.studentEmail}</p>
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600">{new Date(s.submittedAt).toLocaleString()}</td>
                      <td className="max-w-[220px] px-3 py-2 text-xs">
                        {s.responseUrl && (
                          <a href={s.responseUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline">
                            Open <ExternalLink size={11} />
                          </a>
                        )}
                        {s.notes && <p className="mt-0.5 line-clamp-3 text-slate-600">{s.notes}</p>}
                        {assessment.type === 'quiz' && s.quizAnswers && assessment.quizQuestions && (
                          <ol className="mt-2 list-decimal space-y-1 pl-4 text-slate-600">
                            {assessment.quizQuestions.map((question, index) => {
                              const answer = s.quizAnswers?.[index];
                              const correct = answer === question.correctOption;
                              return (
                                <li key={index} className={correct ? 'text-emerald-700' : 'text-red-700'}>
                                  {question.prompt}: {answer === undefined ? 'No answer' : question.options[answer] ?? 'Invalid answer'}
                                  {question.correctOption !== undefined && !correct && (
                                    <span> · Correct: {question.options[question.correctOption]}</span>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        )}
                        {s.feedback && <p className="mt-1 text-emerald-800">Feedback: {s.feedback}</p>}
                      </td>
                      <td className="px-3 py-2">
                        {s.status === 'graded' ? <Badge tone="green">{s.score}/{assessment.maxScore}</Badge> : <Badge tone="amber">Pending</Badge>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {assessment.courseSessionId && assessment.type === 'quiz' ? (
                          <span className="text-xs text-slate-500">Auto-scored</span>
                        ) : (
                          <Button variant={s.status === 'graded' ? 'secondary' : 'primary'} className="!px-3 !py-1 text-xs" onClick={() => setGradingRow(s)}>
                            {s.status === 'graded' ? 'Regrade' : 'Grade'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!(assessment.courseSessionId && assessment.type === 'quiz') && (
            <GradeModal assessment={assessment} submission={gradingRow} onClose={() => setGradingRow(null)} />
          )}
        </div>
      )}
    </Modal>
  );
}

function GradeModal({
  assessment,
  submission,
  onClose,
}: {
  assessment: ManagedAssessmentDto;
  submission: AssessmentSubmissionDto | null;
  onClose: () => void;
}) {
  const grade = useGradeSubmission();
  const [score, setScore] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setScore(submission?.score !== null && submission?.score !== undefined ? String(submission.score) : '');
    setFeedback(submission?.feedback ?? '');
    setError('');
  }, [submission]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!submission) return;
    const value = Number(score);
    if (score === '' || !Number.isInteger(value) || value < 0 || value > assessment.maxScore) {
      return setError(`Enter a whole number from 0 to ${assessment.maxScore}.`);
    }
    try {
      await grade.mutateAsync({ assessmentId: assessment.id, submissionId: submission.id, score: value, feedback: feedback.trim() || null });
      onClose();
    } catch (err) {
      setError(errorText(err, "Couldn't save the grade."));
    }
  }

  return (
    <Modal open={Boolean(submission)} onClose={onClose}>
      {submission && (
        <form onSubmit={submit} className="space-y-3" noValidate>
          <h2 className="text-lg font-semibold text-slate-900">Grade {submission.studentName}</h2>
          {submission.responseUrl && (
            <a href={submission.responseUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline">
              Open submission <ExternalLink size={13} />
            </a>
          )}
          {submission.notes && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{submission.notes}</p>}
          <div>
            <label className={LABEL_CLASS}>Score (out of {assessment.maxScore})</label>
            <Input type="number" min={0} max={assessment.maxScore} value={score} onChange={(e) => setScore(e.target.value)} autoFocus />
          </div>
          <div>
            <label className={LABEL_CLASS}>Feedback</label>
            <textarea rows={3} className={TEXTAREA_CLASS} value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={5000} />
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={grade.isPending}>{grade.isPending ? 'Saving…' : 'Save grade'}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
