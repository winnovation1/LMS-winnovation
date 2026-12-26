import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BookOpenCheck,
  ClipboardCheck,
  Clock3,
  FileQuestion,
  Plus,
  Search,
  Pencil,
  Trash2,
  CheckCircle2,
  Archive,
  CircleHelp,
  ArrowLeft,
  X,
  LoaderCircle,
} from 'lucide-react';
import {
  useCreateTest,
  useDeleteQuestion,
  useDeleteTest,
  usePublishTest,
  useTestPanelSummary,
  useTestPanelTest,
  useTestPanelTests,
  useUpdateQuestion,
  useUpdateTest,
  uploadTestPanelMedia,
  type QuestionInput,
  type QuestionType,
  type TestPanelQuestion,
  type TestPanelTest,
  type TestStatus,
} from '../api';
import { QuestionImportPanel } from './QuestionImportPanel';
import { AIQuestionGeneratorPanel } from './AIQuestionGeneratorPanel';

const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
const fieldClass = 'mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100';
const labelClass = 'block text-sm font-semibold text-slate-700';

function ErrorNotice({ message }: { message: string }) {
  return <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{message}</div>;
}

function StatusPill({ status }: { status: TestStatus }) {
  const styles: Record<TestStatus, string> = {
    draft: 'bg-amber-50 text-amber-700 ring-amber-200',
    published: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${styles[status]}`}>{status}</span>;
}

function MetricCard({ title, value, detail, icon: Icon }: { title: string; value: number; detail: string; icon: LucideIcon }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
          <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
        <span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Icon size={21} /></span>
      </div>
    </div>
  );
}

export function TestPanelDashboardPage() {
  const summary = useTestPanelSummary();
  const tests = useTestPanelTests();
  const recent = (tests.data ?? []).slice(0, 5);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Industry readiness</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Test Panel Dashboard</h1>
          <p className="mt-2 text-sm text-slate-600">Create and maintain pre-joining assessments in one place.</p>
        </div>
        <Link to="/test-panel/tests/new" className={primaryButton}><Plus size={17} /> Create test</Link>
      </div>

      {summary.isError && <ErrorNotice message={summary.error.message} />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard title="Total tests" value={summary.data?.totalTests ?? 0} detail="Created in this Test Panel" icon={ClipboardCheck} />
        <MetricCard title="Published" value={summary.data?.publishedTests ?? 0} detail="Ready for a later assignment phase" icon={CheckCircle2} />
        <MetricCard title="Drafts" value={summary.data?.draftTests ?? 0} detail="Still being prepared" icon={BookOpenCheck} />
        <MetricCard title="Questions" value={summary.data?.totalQuestions ?? 0} detail="Across all tests" icon={FileQuestion} />
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">Recently updated tests</h2>
            <p className="mt-1 text-xs text-slate-500">Your team’s latest test configurations.</p>
          </div>
          <Link to="/test-panel/tests" className="text-sm font-semibold text-blue-600 hover:text-blue-700">View all tests →</Link>
        </div>
        {tests.isLoading ? <p className="p-5 text-sm text-slate-500">Loading tests…</p> : tests.isError ? <div className="p-5"><ErrorNotice message={tests.error.message} /></div> : recent.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <ClipboardCheck className="mx-auto text-slate-300" size={34} />
            <h3 className="mt-3 font-semibold text-slate-900">No tests created yet</h3>
            <p className="mt-1 text-sm text-slate-500">Create your first test and start adding questions.</p>
            <Link to="/test-panel/tests/new" className={`${primaryButton} mt-4`}><Plus size={16} /> Create first test</Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recent.map((test) => <TestRow key={test.id} test={test} />)}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 text-sm text-blue-900">
        <strong>Phase 1 management:</strong> Course Admins and Mentors can build, edit and publish tests. Candidate invitations, test attempts and scoreboards will be connected in the next phases.
      </div>
    </section>
  );
}

function TestRow({ test }: { test: TestPanelTest }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h3 className="truncate font-semibold text-slate-900">{test.title}</h3><StatusPill status={test.status} /></div>
        <p className="mt-1 text-xs text-slate-500">{test._count?.questions ?? test.questions?.length ?? 0} questions · {test.durationMinutes} min · Updated {new Date(test.updatedAt).toLocaleDateString()}</p>
      </div>
      <Link to={`/test-panel/tests/${test.id}/edit`} className={secondaryButton}><Pencil size={15} /> Manage</Link>
    </div>
  );
}

export function TestPanelTestsPage() {
  const tests = useTestPanelTests();
  const deleteTest = useDeleteTest();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | TestStatus>('all');
  const filtered = useMemo(() => (tests.data ?? []).filter((test) =>
    (status === 'all' || test.status === status) &&
    `${test.title} ${test.description ?? ''}`.toLowerCase().includes(search.toLowerCase())
  ), [tests.data, status, search]);

  async function handleDelete(test: TestPanelTest) {
    if (!window.confirm(`Delete “${test.title}”? This also deletes its questions.`)) return;
    try { await deleteTest.mutateAsync(test.id); } catch { /* Error is displayed below. */ }
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-2xl font-bold text-slate-900">Test Management</h1><p className="mt-2 text-sm text-slate-600">Create, edit and publish industry readiness tests.</p></div>
        <Link to="/test-panel/tests/new" className={primaryButton}><Plus size={17} /> Create test</Link>
      </div>
      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[220px] flex-1"><Search size={16} className="absolute left-3 top-3 text-slate-400" /><input className={`${fieldClass} mt-0 pl-9`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tests…" /></div>
        <select className={`${fieldClass} mt-0 w-auto min-w-36`} value={status} onChange={(e) => setStatus(e.target.value as 'all' | TestStatus)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="published">Published</option></select>
      </div>
      {tests.isError && <ErrorNotice message={tests.error.message} />}
      {deleteTest.isError && <ErrorNotice message={deleteTest.error.message} />}
      {tests.isLoading ? <p className="text-sm text-slate-500">Loading tests…</p> : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><ClipboardCheck className="mx-auto text-slate-300" size={36} /><h2 className="mt-3 font-semibold text-slate-900">No matching tests</h2><p className="mt-1 text-sm text-slate-500">Create a test or adjust your search filters.</p></div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">{filtered.map((test) => (
          <article key={test.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><StatusPill status={test.status} /><span className="text-xs text-slate-500">Updated {new Date(test.updatedAt).toLocaleDateString()}</span></div><h2 className="mt-3 text-lg font-bold text-slate-900">{test.title}</h2></div><span className="rounded-xl bg-blue-50 p-2.5 text-blue-600"><ClipboardCheck size={20} /></span></div>
            <p className="mt-2 line-clamp-2 min-h-10 text-sm text-slate-600">{test.description || 'No description added.'}</p>
            <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500"><span className="inline-flex items-center gap-1.5"><FileQuestion size={14} /> {test._count?.questions ?? 0} questions</span><span className="inline-flex items-center gap-1.5"><Clock3 size={14} /> {test.durationMinutes} minutes</span><span>By {test.createdBy.email}</span></div>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4"><Link to={`/test-panel/tests/${test.id}/edit`} className={secondaryButton}><Pencil size={15} /> Edit test</Link>{test.status === 'draft' && <button type="button" onClick={() => void handleDelete(test)} disabled={deleteTest.isPending} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={15} /> Delete</button>}</div>
          </article>
        ))}</div>
      )}
    </section>
  );
}

export function TestPanelCreateTestPage() {
  const { testId } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const testQuery = useTestPanelTest(testId);
  const createTest = useCreateTest();
  const updateTest = useUpdateTest(testId ?? '');
  const publish = usePublishTest(testId ?? '', 'publish');
  const unpublish = usePublishTest(testId ?? '', 'unpublish');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [formError, setFormError] = useState('');
  const test = testQuery.data;
  const isPublished = test?.status === 'published';

  useEffect(() => {
    if (!test) return;
    setTitle(test.title);
    setDescription(test.description ?? '');
    setInstructions(test.instructions ?? '');
    setDurationMinutes(test.durationMinutes);
  }, [test?.id, test?.updatedAt]);

  async function saveTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    const input = { title: title.trim(), description: description.trim(), instructions: instructions.trim(), durationMinutes };
    try {
      if (testId) {
        await updateTest.mutateAsync(input);
      } else {
        const created = await createTest.mutateAsync(input);
        navigate(`/test-panel/tests/${created.id}/edit`, { replace: true });
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save test');
    }
  }

  async function changePublishState() {
    try {
      if (isPublished) await unpublish.mutateAsync();
      else await publish.mutateAsync();
      await testQuery.refetch();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not update publication status');
    }
  }

  if (testId && testQuery.isLoading) return <p className="text-sm text-slate-500">Loading test…</p>;
  if (testId && testQuery.isError) return <ErrorNotice message={testQuery.error.message} />;
  if (testId && !test) return <ErrorNotice message="Test not found." />;

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><Link to="/test-panel/tests" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800"><ArrowLeft size={15} /> Back to tests</Link><h1 className="text-2xl font-bold text-slate-900">{testId ? 'Manage Test' : 'Create New Test'}</h1><p className="mt-2 text-sm text-slate-600">Configure the test details, then build its question set.</p></div>{test && <StatusPill status={test.status} />}</div>
      {formError && <ErrorNotice message={formError} />}
      <form onSubmit={saveTest} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-2"><ClipboardCheck className="text-blue-600" size={20} /><h2 className="font-semibold text-slate-900">Test details</h2></div>
        <div className="grid gap-5 md:grid-cols-2">
          <label className={`${labelClass} md:col-span-2`}>Test title<input required minLength={3} maxLength={160} className={fieldClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Full Stack Developer Readiness Test" disabled={isPublished} /></label>
          <label className={`${labelClass} md:col-span-2`}>Description<textarea rows={2} maxLength={1000} className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does this test evaluate?" disabled={isPublished} /></label>
          <label className={`${labelClass} md:col-span-2`}>Candidate instructions<textarea rows={3} maxLength={5000} className={fieldClass} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions that will be shown when candidate access is added." disabled={isPublished} /></label>
          <label className={labelClass}>Duration (minutes)<input required type="number" min={1} max={600} className={fieldClass} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} disabled={isPublished} /></label>
          <div className="self-end text-xs leading-5 text-slate-500">Question marks are added together to calculate the test's maximum score.</div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5"><p className="text-xs text-slate-500">New tests are saved as drafts. You can publish after adding questions.</p><button type="submit" className={primaryButton} disabled={isPublished || createTest.isPending || updateTest.isPending}>{createTest.isPending || updateTest.isPending ? 'Saving…' : testId ? 'Save changes' : 'Create test'}</button></div>
      </form>

      {test && <QuestionManager test={test} onChanged={() => void testQuery.refetch()} />}
      {test && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div><h2 className="font-semibold text-slate-900">Publication status</h2><p className="mt-1 text-sm text-slate-500">{isPublished ? 'This test is published. Unpublish it before making changes.' : 'Publish when the details and questions are ready.'}</p></div><button type="button" onClick={() => void changePublishState()} disabled={publish.isPending || unpublish.isPending || (!isPublished && (test.questions?.length ?? 0) === 0)} className={isPublished ? secondaryButton : primaryButton}>{isPublished ? <><Archive size={16} /> Unpublish test</> : <><CheckCircle2 size={16} /> Publish test</>}</button></div>}
    </section>
  );
}

function QuestionManager({ test, onChanged }: { test: TestPanelTest; onChanged: () => void }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const updateQuestion = useUpdateQuestion(test.id, editingId ?? '');
  const deleteQuestion = useDeleteQuestion(test.id);
  const [prompt, setPrompt] = useState('');
  const [type, setType] = useState<QuestionType>('single_choice');
  const [options, setOptions] = useState(['', '', '', '']);
  const [singleCorrect, setSingleCorrect] = useState(0);
  const [multipleCorrect, setMultipleCorrect] = useState<number[]>([]);
  const [shortAnswer, setShortAnswer] = useState('');
  const [explanation, setExplanation] = useState('');
  const [points, setPoints] = useState(1);
  const [error, setError] = useState('');
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const isDraft = test.status === 'draft';
  const questionList = test.questions ?? [];

  function resetForm() {
    setEditingId(null); setPrompt(''); setType('single_choice'); setOptions(['', '', '', '']); setSingleCorrect(0); setMultipleCorrect([]); setShortAnswer(''); setExplanation(''); setPoints(1); setMediaUrls([]); setError(''); setShowManualForm(false);
  }

  function beginEdit(question: TestPanelQuestion) {
    setEditingId(question.id);
    setShowManualForm(true); setShowImportPanel(false);
    setPrompt(question.prompt);
    setType(question.type);
    setOptions(question.options?.length ? question.options : ['', '']);
    setSingleCorrect(typeof question.correctAnswer === 'string' ? Math.max(0, (question.options ?? []).indexOf(question.correctAnswer)) : 0);
    setMultipleCorrect(Array.isArray(question.correctAnswer) ? question.correctAnswer.map((answer) => (question.options ?? []).indexOf(answer)).filter((index) => index >= 0) : []);
    setShortAnswer(typeof question.correctAnswer === 'string' && question.type === 'short_answer' ? question.correctAnswer : '');
    setExplanation(question.explanation ?? '');
    setPoints(question.points);
    setMediaUrls(question.mediaUrls ?? []);
    setError('');
  }

  async function saveQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    const cleanedOptions = options.map((option) => option.trim()).filter(Boolean);
    const payload: QuestionInput = {
      prompt: prompt.trim(), type, explanation: explanation.trim(), points, mediaUrls,
      ...(type === 'short_answer' ? (shortAnswer.trim() ? { correctAnswer: shortAnswer.trim() } : {}) : {
        options: cleanedOptions,
        correctAnswer: type === 'single_choice' ? options[singleCorrect]?.trim() : multipleCorrect.map((index) => options[index]?.trim()).filter((value): value is string => Boolean(value)),
      }),
    };
    if (!payload.prompt || payload.prompt.length < 5) { setError('Enter a question with at least 5 characters.'); return; }
    if (type !== 'short_answer' && cleanedOptions.length < 2) { setError('Add at least two non-empty options.'); return; }
    if (type === 'multiple_choice' && (!Array.isArray(payload.correctAnswer) || payload.correctAnswer.length === 0)) { setError('Select at least one correct option.'); return; }
    if (type === 'single_choice' && typeof payload.correctAnswer !== 'string') { setError('Select the correct option.'); return; }
    if (!editingId) { setError('Use AI generation or file import to add questions.'); return; }
    try {
      await updateQuestion.mutateAsync(payload);
      resetForm(); onChanged();
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not save question'); }
  }

  async function removeQuestion(question: TestPanelQuestion) {
    if (!window.confirm('Delete this question?')) return;
    try { await deleteQuestion.mutateAsync(question.id); onChanged(); } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not delete question'); }
  }

  function toggleMultipleCorrect(index: number) {
    setMultipleCorrect((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index]);
  }

  async function addQuestionImages(files: FileList | null) {
    if (!files?.length) return;
    setMediaUploading(true); setError('');
    try {
      const remaining = Math.max(0, 8 - mediaUrls.length);
      const selected = Array.from(files).slice(0, remaining);
      const urls = await Promise.all(selected.map((file) => uploadTestPanelMedia(file)));
      setMediaUrls((current) => [...current, ...urls].slice(0, 8));
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not upload question image');
    } finally {
      setMediaUploading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Questions <span className="ml-1 text-sm font-medium text-slate-500">({questionList.length})</span></h2><p className="mt-1 text-sm text-slate-500">Add objective or short-answer questions and set their marks.</p></div><div className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">Total marks: {questionList.reduce((sum, question) => sum + question.points, 0)}</div></div>
      {questionList.length > 0 && <div className="space-y-3">{questionList.map((question, index) => (
        <article key={question.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-sm font-bold text-blue-700">{index + 1}</span><div className="min-w-0"><p className="font-semibold text-slate-900">{question.prompt}</p><p className="mt-1 text-xs capitalize text-slate-500">{question.type.replace('_', ' ')} · {question.points} {question.points === 1 ? 'mark' : 'marks'}</p>{question.options && <ul className="mt-2 grid gap-1 text-xs text-slate-600 sm:grid-cols-2">{question.options.map((option) => <li key={option} className="rounded-md bg-slate-50 px-2 py-1">{option}{(Array.isArray(question.correctAnswer) ? question.correctAnswer.includes(option) : question.correctAnswer === option) && <span className="ml-2 font-semibold text-emerald-700">· Correct</span>}</li>)}</ul>}{question.mediaUrls?.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{question.mediaUrls.map((url) => <a href={url} target="_blank" rel="noreferrer" key={url}><img src={url} alt="Question attachment" className="h-16 w-24 rounded-md border border-slate-200 object-cover" /></a>)}</div>}</div></div>{isDraft && <div className="flex gap-1"><button type="button" onClick={() => beginEdit(question)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-600" aria-label="Edit question"><Pencil size={16} /></button><button type="button" onClick={() => void removeQuestion(question)} className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete question"><Trash2 size={16} /></button></div>}</div></article>
      ))}</div>}
      {!isDraft ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">This test is published. Unpublish it before editing its questions.</div> : (
        <div className="space-y-4">
          <AIQuestionGeneratorPanel testId={test.id} onComplete={onChanged} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setShowImportPanel((open) => !open); setShowManualForm(false); setEditingId(null); }} className={primaryButton}><Plus size={17} /> Add questions from files</button>

          </div>
          {showImportPanel && <QuestionImportPanel testId={test.id} onComplete={onChanged} onClose={() => setShowImportPanel(false)} />}
          {showManualForm && <form onSubmit={saveQuestion} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2"><Plus size={18} className="text-blue-600" /><h3 className="font-semibold text-slate-900">{editingId ? 'Edit question' : 'Add a question'}</h3></div>
          {error && <div className="mb-4"><ErrorNotice message={error} /></div>}
          <div className="grid gap-4 md:grid-cols-2">
            <label className={`${labelClass} md:col-span-2`}>Question<textarea required minLength={5} rows={3} className={fieldClass} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Write the question here…" /></label>
            <label className={labelClass}>Question type<select className={fieldClass} value={type} onChange={(e) => setType(e.target.value as QuestionType)}><option value="single_choice">Single choice</option><option value="multiple_choice">Multiple choice</option><option value="short_answer">Short answer</option></select></label>
            <label className={labelClass}>Marks<input type="number" min={1} max={1000} className={fieldClass} value={points} onChange={(e) => setPoints(Number(e.target.value))} /></label>
            {type !== 'short_answer' ? <div className="md:col-span-2"><div className="mb-2 flex items-center justify-between"><span className={labelClass}>Answer options</span><span className="text-xs text-slate-500">{type === 'single_choice' ? 'Select one correct answer' : 'Select all correct answers'}</span></div><div className="space-y-2">{options.map((option, index) => <div key={index} className="flex items-center gap-2"><input aria-label={`Option ${index + 1}`} className={`${fieldClass} mt-0`} value={option} onChange={(e) => setOptions((current) => current.map((item, itemIndex) => itemIndex === index ? e.target.value : item))} placeholder={`Option ${index + 1}`} />{type === 'single_choice' ? <input type="radio" name="correctOption" aria-label={`Mark option ${index + 1} correct`} checked={singleCorrect === index} onChange={() => setSingleCorrect(index)} className="h-4 w-4 accent-blue-600" /> : <input type="checkbox" aria-label={`Mark option ${index + 1} correct`} checked={multipleCorrect.includes(index)} onChange={() => toggleMultipleCorrect(index)} className="h-4 w-4 accent-blue-600" />}{options.length > 2 && <button type="button" onClick={() => { setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index)); setMultipleCorrect((current) => current.filter((item) => item !== index).map((item) => item > index ? item - 1 : item)); if (singleCorrect === index) setSingleCorrect(0); else if (singleCorrect > index) setSingleCorrect(singleCorrect - 1); }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove option"><Trash2 size={15} /></button>}</div>)}</div><button type="button" onClick={() => setOptions((current) => current.length < 8 ? [...current, ''] : current)} disabled={options.length >= 8} className="mt-2 text-sm font-semibold text-blue-600 disabled:text-slate-400">+ Add option</button></div> : <label className={`${labelClass} md:col-span-2`}>Expected answer (optional)<input className={fieldClass} value={shortAnswer} onChange={(e) => setShortAnswer(e.target.value)} placeholder="Expected answer for reference or later evaluation" /></label>}
            <div className="md:col-span-2 space-y-2">
              <label className={labelClass}>Question images / diagrams<input type="file" accept="image/png,image/jpeg,image/webp" multiple className={`${fieldClass} file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold`} disabled={mediaUploading || mediaUrls.length >= 8} onChange={(event) => { void addQuestionImages(event.target.files); event.currentTarget.value = ''; }} /></label>
              {mediaUploading && <p className="flex items-center gap-2 text-xs text-slate-500"><LoaderCircle size={14} className="animate-spin" /> Uploading images…</p>}
              {mediaUrls.length > 0 && <div className="flex flex-wrap gap-2">{mediaUrls.map((url) => <div key={url} className="relative"><img src={url} alt="Question attachment preview" className="h-20 w-28 rounded-lg border border-slate-200 object-cover" /><button type="button" className="absolute -right-2 -top-2 rounded-full bg-white p-1 text-rose-600 shadow" onClick={() => setMediaUrls((current) => current.filter((item) => item !== url))} aria-label="Remove image"><X size={13} /></button></div>)}</div>}
              <p className="text-xs text-slate-500">Up to 8 images per question, 10 MB each. File storage must be configured on the server.</p>
            </div>
            <label className={`${labelClass} md:col-span-2`}>Explanation (optional)<textarea rows={2} className={fieldClass} value={explanation} onChange={(e) => setExplanation(e.target.value)} placeholder="Add an explanation for the correct answer." /></label>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">{editingId && <button type="button" onClick={resetForm} className={secondaryButton}>Cancel edit</button>}<button type="submit" className={primaryButton} disabled={updateQuestion.isPending}>{updateQuestion.isPending ? 'Saving…' : editingId ? 'Save question' : 'Add question'}</button></div>
          </form>}
        </div>
      )}
    </div>
  );
}

function PhaseTwoNotice({ title, description }: { title: string; description: string }) {
  return <section className="space-y-5"><div><h1 className="text-2xl font-bold text-slate-900">{title}</h1><p className="mt-2 text-sm text-slate-600">{description}</p></div><div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><CircleHelp size={24} /></div><h2 className="mt-4 font-semibold text-slate-900">Coming in the next phase</h2><p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">Test authoring is available now. Candidate-specific assignments, invitations, test attempts and score reporting will be connected separately after the management workflow is complete.</p><Link to="/test-panel/tests" className={`${secondaryButton} mt-5`}>Go to Test Management</Link></div></section>;
}

export function TestPanelAssignmentsPage() {
  return <PhaseTwoNotice title="Test Assignments" description="Candidate-specific test assignment and email notification will be implemented in the next phase." />;
}

export function TestPanelResultsPage() {
  return <PhaseTwoNotice title="Test Results" description="Candidate attempts, evaluation results and the Trainer read-only scoreboard will be connected after individual test access is implemented." />;
}
