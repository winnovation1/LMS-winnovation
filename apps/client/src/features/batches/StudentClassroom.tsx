import { useState, type FormEvent } from 'react';
import { CheckCircle2, ClipboardCheck,GraduationCap, ExternalLink, FolderOpen, Link2, Upload } from 'lucide-react';
import type { StudentAssessmentDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { Tabs } from '../../components/ui/Tabs';
import { EmptyState, LABEL_CLASS, TEXTAREA_CLASS } from '../../components/ui/PageHeader';
import { MAX_UPLOAD_MB, useClassResources, useMyAssessments, useSubmitAssessment, useUploadFile } from './api';
import { ResourceRow } from './ClassResourcesManager';
import { errorText } from './errorText';
import { formatDate } from './format';

function assignmentState(a: StudentAssessmentDto): { label: string; tone: 'green' | 'blue' | 'red' | 'amber' | 'slate' } {
  if (a.submission?.status === 'graded') return { label: `Graded ${a.submission.score}/${a.maxScore}`, tone: 'green' };
  if (a.submission) return { label: 'Submitted', tone: 'blue' };
  if (a.dueDate && new Date(a.dueDate) < new Date()) return { label: 'Overdue', tone: 'red' };
  if (new Date(a.scheduledDate) > new Date()) return { label: 'Upcoming', tone: 'slate' };
  return { label: 'To do', tone: 'amber' };
}

/** Student: every assessment (optionally one course) with submit / grade view. */
export function StudentAssignmentsList({ courseId }: { courseId?: string }) {
  const { data = [], isLoading } = useMyAssessments();
  const [submitting, setSubmitting] = useState<StudentAssessmentDto | null>(null);
  const items = courseId ? data.filter((a) => a.courseId === courseId) : data;

  if (isLoading) return <div className="flex justify-center py-8"><Spinner /></div>;
  if (items.length === 0) {
    return <EmptyState icon={<ClipboardCheck size={26} />} title="No assignments yet" description="Your trainer's assignments, quizzes and exams will show up here." />;
  }

  return (
    <>
      <div className="divide-y divide-slate-100">
        {items.map((a) => {
          const st = assignmentState(a);
          const dueMs = a.dueDate ? new Date(a.dueDate).getTime() - Date.now() : null;
const nearDue = dueMs !== null &&
 dueMs > 0 && dueMs <= 48 * 60 * 60 * 1000 && !a.submission;
 const submitted = !!a.submission;
          return (
            <div key={a.id} className={`py-3 ${submitted? 'rounded-lg bg-green-50 px-3' : nearDue ?'rounded-lg bg-amber-50 px-3' :''}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-800">{a.title}</p>
                    <Badge tone="purple">{a.type}</Badge>
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {nearDue && <Badge tone="amber">Due soon</Badge>}
                   {submitted && <GraduationCap size={16} className="text-green-600" />} 
                  </div>
                  <p className="text-xs text-slate-500">
                    {!courseId && `${a.courseTitle} · `}
                    {a.topic && `${a.topic} · `}
                    {a.dueDate ? `Due ${formatDate(a.dueDate)}` : `On ${formatDate(a.scheduledDate)}`} · Max score {a.maxScore}
                  </p>
                </div>
                {a.submission?.status !== 'graded' && new Date(a.scheduledDate) <= new Date() && (
                  <Button className="!px-3 !py-1.5 text-xs" variant={a.submission ? 'secondary' : 'primary'} onClick={() => setSubmitting(a)}>
                    {a.submission ? 'Update submission' : 'Submit'}
                  </Button>
                )}
              </div>
              {a.instructions && <p className="mt-1.5 whitespace-pre-line text-xs text-slate-600">{a.instructions}</p>}
              {a.attachmentUrl && (
                <a href={a.attachmentUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
                  Assignment file <ExternalLink size={11} />
                </a>
              )}
              {a.submission?.status === 'graded' && a.submission.feedback && (
                <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  <CheckCircle2 size={12} className="mr-1 inline" /> Feedback: {a.submission.feedback}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <SubmitModal assessment={submitting} onClose={() => setSubmitting(null)} />
    </>
  );
}

function SubmitModal({ assessment, onClose }: { assessment: StudentAssessmentDto | null; onClose: () => void }) {
  const submit = useSubmitAssessment();
  const upload = useUploadFile();
  const [mode, setMode] = useState<'file' | 'link'>('file');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [quizAnswers, setQuizAnswers] = useState<number[]>([-1, -1, -1, -1, -1]);
  const [error, setError] = useState('');
  const [lastId, setLastId] = useState<string | null>(null);

  if ((assessment?.id ?? null) !== lastId) {
    setLastId(assessment?.id ?? null);
    setMode(assessment?.submission?.responseUrl ? 'link' : 'file');
    setUrl(assessment?.submission?.responseUrl ?? '');
    setNotes(assessment?.submission?.notes ?? '');
    setQuizAnswers([-1, -1, -1, -1, -1]);
    setFile(null);
    setError('');
  }

  async function handle(e: FormEvent) {
    e.preventDefault();
    if (!assessment) return;
    setError('');
    let responseUrl: string | null = null;
    try {
      if (assessment.type === 'quiz') {
        if (!assessment.quizQuestions || assessment.quizQuestions.length !== 5) {
          return setError('This quiz is not ready yet. Please contact your trainer.');
        }
        if (quizAnswers.some((answer) => answer < 0)) {
          return setError('Answer all five questions before submitting.');
        }
        await submit.mutateAsync({ assessmentId: assessment.id, quizAnswers });
        onClose();
        return;
      }
      if (mode === 'file' && file) {
        responseUrl = (await upload.mutateAsync({ file, folder: 'submissions' })).url;
      } else if (mode === 'link' && url.trim()) {
        if (!/^https?:\/\//i.test(url.trim())) return setError('Enter a full link starting with https://');
        responseUrl = url.trim();
      }
      if (!responseUrl && !notes.trim()) return setError('Attach a file or link, or write your answer.');
      await submit.mutateAsync({ assessmentId: assessment.id, responseUrl, notes: notes.trim() || null });
      onClose();
    } catch (err) {
      setError(errorText(err, "Your submission couldn't be saved."));
    }
  }

  const busy = submit.isPending || upload.isPending;

  return (
    <Modal open={Boolean(assessment)} onClose={onClose}>
      {assessment && (
        <form onSubmit={handle} className="space-y-3" noValidate>
          <h2 className="text-lg font-semibold text-slate-900">Submit: {assessment.title}</h2>
          <p className="text-xs text-slate-500">{assessment.courseTitle}{assessment.dueDate ? ` · due ${formatDate(assessment.dueDate)}` : ''}</p>
          {assessment.type === 'quiz' ? (
            <div className="max-h-[55vh] space-y-4 overflow-y-auto">
              {(assessment.quizQuestions ?? []).map((question, questionIndex) => (
                <fieldset key={questionIndex} className="space-y-2 border-b border-slate-100 pb-3">
                  <legend className="text-sm font-semibold text-slate-800">
                    {questionIndex + 1}. {question.prompt}
                  </legend>
                  {question.options.map((option, optionIndex) => (
                    <label key={optionIndex} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                      <input
                        type="radio"
                        name={`quiz-question-${questionIndex}`}
                        checked={quizAnswers[questionIndex] === optionIndex}
                        onChange={() => setQuizAnswers((answers) => answers.map((answer, index) => index === questionIndex ? optionIndex : answer))}
                      />
                      {option}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
          ) : (
            <>
              <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium">
                {(['file', 'link'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMode(m)} className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 ${mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
                    {m === 'file' ? <><Upload size={13} /> Upload file</> : <><Link2 size={13} /> Paste link</>}
                  </button>
                ))}
              </div>
              {mode === 'file' ? (
                <div>
                  <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium" />
                  <p className="mt-1 text-[11px] text-slate-500">PDF, document, notebook, image or zip — up to {MAX_UPLOAD_MB} MB.</p>
                </div>
              ) : (
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/… or Google Drive link" />
              )}
            </>
          )}
          {assessment.type !== 'quiz' && (
            <div>
              <label className={LABEL_CLASS}>Answer / notes (optional)</label>
              <textarea rows={4} className={TEXTAREA_CLASS} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} />
            </div>
          )}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{upload.isPending ? 'Uploading…' : submit.isPending ? 'Submitting…' : 'Submit'}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

type Tab = 'resources' | 'assignments';

/** Shown under the course player: class resources + assignments for one course. */
export function CourseClassroomPanel({ courseId }: { courseId: string }) {
  const [tab, setTab] = useState<Tab>('resources');
  const { data: resources = [], isLoading } = useClassResources({ courseId });
  const { data: assessments = [] } = useMyAssessments();
  const count = assessments.filter((a) => a.courseId === courseId).length;

  return (
    <Card>
      <h2 className="mb-2 flex items-center gap-2 font-semibold text-slate-900"><FolderOpen size={17} /> Classroom</h2>
      <Tabs<Tab>
        tabs={[
          { value: 'resources', label: `Class resources (${resources.length})` },
          { value: 'assignments', label: `Assignments (${count})` },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="mt-2">
        {tab === 'resources' ? (
          isLoading ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : resources.length === 0 ? (
            <EmptyState icon={<FolderOpen size={24} />} title="No class resources yet" description="PDFs, slides and links your trainer shares will appear here." />
          ) : (
            <div className="divide-y divide-slate-100">
              {resources.map((r) => <ResourceRow key={r.id} resource={r} />)}
            </div>
          )
        ) : (
          <StudentAssignmentsList courseId={courseId} />
        )}
      </div>
    </Card>
  );
}
