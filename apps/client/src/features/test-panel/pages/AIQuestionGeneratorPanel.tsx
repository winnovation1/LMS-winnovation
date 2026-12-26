import { useMemo, useState } from 'react';
import { CheckCircle2, LoaderCircle, Sparkles, Trash2 } from 'lucide-react';
import {
  useBulkCreateQuestions,
  useGenerateTestPanelQuestions,
  type QuestionInput,
  type QuestionType,
} from '../api';

const fieldClass = 'mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100';
const labelClass = 'block text-sm font-semibold text-slate-700';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50';
const lightButtonClass = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

function questionIssue(question: QuestionInput): string | null {
  if (question.prompt.trim().length < 5) return 'Question text must contain at least 5 characters.';
  const options = (question.options ?? []).map((option) => option.trim()).filter(Boolean);
  if (question.type === 'single_choice') {
    if (options.length < 2) return 'Add at least two options.';
    if (typeof question.correctAnswer !== 'string' || !options.includes(question.correctAnswer)) return 'Select a valid correct option.';
  }
  if (question.type === 'multiple_choice') {
    if (options.length < 2) return 'Add at least two options.';
    if (!Array.isArray(question.correctAnswer) || question.correctAnswer.length === 0 || question.correctAnswer.some((answer) => !options.includes(answer))) return 'Select at least one valid correct answer.';
  }
  if (question.type === 'short_answer' && (typeof question.correctAnswer !== 'string' || !question.correctAnswer.trim())) return 'Add an expected answer.';
  return null;
}

export function AIQuestionGeneratorPanel({ testId, onComplete }: { testId: string; onComplete: () => void }) {
  const generate = useGenerateTestPanelQuestions(testId);
  const bulkCreate = useBulkCreateQuestions(testId);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(5);
  const [type, setType] = useState<QuestionType>('single_choice');
  const [drafts, setDrafts] = useState<QuestionInput[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reviewIssues = useMemo(() => drafts.filter((question) => questionIssue(question)).length, [drafts]);

  function updateDraft(index: number, patch: Partial<QuestionInput>) {
    setDrafts((current) => current.map((question, itemIndex) => itemIndex === index ? { ...question, ...patch } : question));
  }

  async function generateDrafts() {
    setError('');
    setNotice('');
    if (topic.trim().length < 5) {
      setError('Enter a topic, keyword or reference question with at least 5 characters.');
      return;
    }
    if (drafts.length > 0 && !window.confirm('Replace the current unsaved AI question drafts?')) return;
    try {
      const questions = await generate.mutateAsync({ topic: topic.trim(), count, type });
      setDrafts(questions);
      setNotice(`${questions.length} questions generated. Review the wording and answer keys before saving.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not generate questions.');
    }
  }

  async function saveDrafts() {
    setError('');
    setNotice('');
    if (drafts.length === 0) return;
    if (reviewIssues > 0) {
      setError(`Review the ${reviewIssues} highlighted question(s) before saving.`);
      return;
    }
    try {
      const payload = drafts.map((question) => ({
        ...question,
        prompt: question.prompt.trim(),
        options: question.type === 'short_answer' ? undefined : (question.options ?? []).map((option) => option.trim()).filter(Boolean),
        explanation: question.explanation?.trim() ?? '',
        points: Math.max(1, Math.min(1000, Math.trunc(question.points || 1))),
        mediaUrls: question.mediaUrls ?? [],
      }));
      await bulkCreate.mutateAsync(payload);
      setNotice(`${payload.length} approved questions added to this test.`);
      setDrafts([]);
      onComplete();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save generated questions.');
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/80 via-white to-blue-50/70 p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-violet-100 p-3 text-violet-700"><Sparkles size={21} /></span>
          <div>
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-900">AI Question Generator</h3><span className="rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-bold text-violet-700">AI powered</span></div>
            <p className="mt-1 max-w-2xl text-sm leading-5 text-slate-600">Enter a topic or reference question and generate a question set. Review, edit or remove each draft before adding it to the test.</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_180px_190px]">
        <label className={labelClass}>Topic, keyword or reference question
          <textarea className={fieldClass} rows={3} maxLength={1000} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. Python lists and tuples, React hooks, SQL joins, or explain binary search…" />
        </label>
        <label className={labelClass}>Number of questions
          <input className={fieldClass} type="number" min={1} max={20} step={1} value={count} onChange={(event) => setCount(Math.max(1, Math.min(20, Number(event.target.value) || 1)))} />
          <span className="mt-1 block text-xs font-normal text-slate-500">Choose 1–20 questions per generation.</span>
        </label>
        <label className={labelClass}>Question format
          <select className={fieldClass} value={type} onChange={(event) => setType(event.target.value as QuestionType)}>
            <option value="single_choice">Single choice (MCQ)</option>
            <option value="multiple_choice">Multiple choice</option>
            <option value="short_answer">Short answer</option>
          </select>
        </label>
      </div>

      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">{notice}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-violet-100 pt-4">
        <p className="max-w-xl text-xs leading-5 text-slate-500">AI output is a draft, not a verified answer key. The Trainer should review every question before saving or publishing.</p>
        <button type="button" className={buttonClass} onClick={() => void generateDrafts()} disabled={generate.isPending || bulkCreate.isPending || !topic.trim()}>
          {generate.isPending ? <><LoaderCircle size={16} className="animate-spin" /> Generating…</> : <><Sparkles size={16} /> Generate {count} questions</>}
        </button>
      </div>

      {drafts.length > 0 && (
        <div className="space-y-3 border-t border-violet-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h4 className="font-semibold text-slate-900">Review generated questions ({drafts.length})</h4><p className="mt-1 text-xs text-slate-500">Edit the text and answer keys, or remove questions you do not want.</p></div>
            <button type="button" className={lightButtonClass} onClick={() => setDrafts([])} disabled={bulkCreate.isPending}>Discard all drafts</button>
          </div>
          {drafts.map((question, index) => {
            const issue = questionIssue(question);
            const options = question.options ?? [];
            return (
              <article key={index} className={`space-y-3 rounded-xl border bg-white p-4 ${issue ? 'border-amber-300' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-800">Question {index + 1} <span className="ml-1 font-normal capitalize text-slate-500">· {question.type.replace('_', ' ')}</span></span>
                  <div className="flex items-center gap-2">{issue && <span className="text-xs font-semibold text-amber-700">Needs review</span>}<button type="button" className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => setDrafts((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove generated question ${index + 1}`}><Trash2 size={15} /></button></div>
                </div>
                <label className="block text-xs font-semibold text-slate-600">Question text<textarea className={`${fieldClass} font-normal`} rows={3} value={question.prompt} onChange={(event) => updateDraft(index, { prompt: event.target.value })} /></label>
                {question.type !== 'short_answer' && (
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-600">Options (one per line)<textarea className={`${fieldClass} font-normal`} rows={5} value={options.join('\n')} onChange={(event) => updateDraft(index, { options: event.target.value.split('\n').map((option) => option.trim()).filter(Boolean) })} /></label>
                    {question.type === 'single_choice' ? (
                      <label className="block text-xs font-semibold text-slate-600">Correct answer<select className={`${fieldClass} font-normal`} value={typeof question.correctAnswer === 'string' ? question.correctAnswer : ''} onChange={(event) => updateDraft(index, { correctAnswer: event.target.value })}><option value="">Select the correct option…</option>{options.map((option, optionIndex) => <option key={`${optionIndex}-${option}`} value={option}>{String.fromCharCode(65 + optionIndex)}. {option}</option>)}</select></label>
                    ) : (
                      <div className="rounded-lg bg-slate-50 p-3"><p className="mb-2 text-xs font-semibold text-slate-600">Select all correct answers</p><div className="grid gap-2">{options.map((option, optionIndex) => <label key={`${optionIndex}-${option}`} className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-0.5" checked={Array.isArray(question.correctAnswer) && question.correctAnswer.includes(option)} onChange={(event) => { const current = Array.isArray(question.correctAnswer) ? question.correctAnswer : []; updateDraft(index, { correctAnswer: event.target.checked ? [...current, option] : current.filter((answer) => answer !== option) }); }} />{String.fromCharCode(65 + optionIndex)}. {option}</label>)}</div></div>
                    )}
                  </div>
                )}
                {question.type === 'short_answer' && <label className="block text-xs font-semibold text-slate-600">Expected answer<input className={`${fieldClass} font-normal`} value={typeof question.correctAnswer === 'string' ? question.correctAnswer : ''} onChange={(event) => updateDraft(index, { correctAnswer: event.target.value })} /></label>}
                <div className="grid gap-3 md:grid-cols-[1fr_140px]">
                  <label className="block text-xs font-semibold text-slate-600">Explanation<textarea className={`${fieldClass} font-normal`} rows={2} value={question.explanation ?? ''} onChange={(event) => updateDraft(index, { explanation: event.target.value })} /></label>
                  <label className="block text-xs font-semibold text-slate-600">Marks<input className={`${fieldClass} font-normal`} type="number" min={1} max={1000} value={question.points} onChange={(event) => updateDraft(index, { points: Math.max(1, Number(event.target.value) || 1) })} /></label>
                </div>
              </article>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-violet-100 pt-4">
            <p className="text-xs text-slate-600">{reviewIssues > 0 ? `${reviewIssues} question(s) need attention.` : 'All generated questions pass the review checks.'}</p>
            <button type="button" className={buttonClass} onClick={() => void saveDrafts()} disabled={bulkCreate.isPending || generate.isPending || drafts.length === 0 || reviewIssues > 0}>
              {bulkCreate.isPending ? <><LoaderCircle size={16} className="animate-spin" /> Saving…</> : <><CheckCircle2 size={16} /> Add all {drafts.length} questions to test</>}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
