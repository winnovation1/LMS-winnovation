import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileImage, FileSpreadsheet, FileText, LoaderCircle, Trash2, Upload, X } from 'lucide-react';
import {
  useBulkCreateQuestions,
  uploadTestPanelMedia,
  type QuestionInput,
  type QuestionType,
} from '../api';
import { downloadQuestionTemplate, extractQuestionsFromFile, MAX_IMPORT_FILE_BYTES, type ImportedQuestionDraft } from '../questionImport';

const inputClass = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
const lightButtonClass = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';


export function QuestionImportPanel({ testId, onComplete, onClose }: { testId: string; onComplete: () => void; onClose: () => void }) {
  const bulkCreate = useBulkCreateQuestions(testId);
  const [drafts, setDrafts] = useState<ImportedQuestionDraft[]>([]);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [sourceNames, setSourceNames] = useState<string[]>([]);

  const reviewIssues = useMemo(() => drafts.reduce((count, question) => {
    if (question.prompt.trim().length < 5) return count + 1;
    if (question.type === 'single_choice') {
      if (question.options.length < 2 || typeof question.correctAnswer !== 'string' || !question.options.includes(question.correctAnswer)) return count + 1;
    }
    if (question.type === 'multiple_choice') {
      if (question.options.length < 2 || !Array.isArray(question.correctAnswer) || question.correctAnswer.length === 0 || question.correctAnswer.some((answer) => !question.options.includes(answer))) return count + 1;
    }
    return count;
  }, 0), [drafts]);

  function updateDraft(index: number, patch: Partial<ImportedQuestionDraft>) {
    setDrafts((current) => current.map((question, itemIndex) => itemIndex === index ? { ...question, ...patch } : question));
  }

  async function processFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    setError(''); setWarnings([]); setDrafts([]); setSourceNames(files.map((file) => file.name));
    setProcessing(true);
    const combined: ImportedQuestionDraft[] = [];
    const importWarnings: string[] = [];
    try {
      for (const file of files) {
        if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error(`${file.name} is larger than 10 MB.`);
        const extracted = await extractQuestionsFromFile(file, setStatus);
        if (['png', 'jpg', 'jpeg', 'webp'].includes(file.name.split('.').pop()?.toLowerCase() ?? '')) {
          try {
            setStatus(`Uploading source image: ${file.name}`);
            const mediaUrl = await uploadTestPanelMedia(file);
            combined.push(...extracted.map((question) => ({ ...question, mediaUrls: [mediaUrl] })));
          } catch (uploadError) {
            importWarnings.push(`${file.name}: OCR worked, but the original image could not be attached. ${uploadError instanceof Error ? uploadError.message : ''}`);
            combined.push(...extracted);
          }
        } else {
          combined.push(...extracted);
        }
        setStatus(`Extracted ${combined.length} question${combined.length === 1 ? '' : 's'} so far…`);
      }
      if (combined.length > 200) throw new Error('A single import can contain up to 200 questions. Split the files into smaller imports.');
      setDrafts(combined);
      setWarnings(importWarnings);
      setStatus(`Review ${combined.length} extracted question${combined.length === 1 ? '' : 's'} before adding them to the test.`);
    } catch (processError) {
      setError(processError instanceof Error ? processError.message : 'Could not read the selected files.');
    } finally {
      setProcessing(false);
    }
  }

  async function addQuestions() {
    setError('');
    if (!drafts.length) return;
    if (reviewIssues > 0) {
      setError(`Review the ${reviewIssues} highlighted question${reviewIssues === 1 ? '' : 's'} first. Select a valid answer key for every multiple-choice question.`);
      return;
    }
    const payload: QuestionInput[] = drafts.map((draft) => ({
      prompt: draft.prompt.trim(),
      type: draft.type,
      ...(draft.type !== 'short_answer' ? { options: draft.options.map((option) => option.trim()).filter(Boolean) } : {}),
      ...(draft.correctAnswer !== null ? { correctAnswer: draft.correctAnswer } : {}),
      explanation: draft.explanation.trim(),
      points: draft.points,
      mediaUrls: draft.mediaUrls,
    }));
    setSaving(true);
    try {
      await bulkCreate.mutateAsync(payload);
      onComplete();
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not add the imported questions.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">Import a question set</h3>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">Upload a question paper or question images. We extract what we can, then let you review and correct every question before saving.</p>
        </div>
        <button type="button" className="rounded-lg p-2 text-slate-500 hover:bg-white" onClick={onClose} aria-label="Close import panel"><X size={18} /></button>
      </div>

      <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-200 bg-white px-4 py-6 text-center hover:border-blue-400">
        <Upload className="text-blue-600" size={26} />
        <span className="font-semibold text-slate-800">Choose question files</span>
        <span className="text-xs text-slate-500">PDF · DOCX · XLSX · CSV · TXT · JPG · PNG · WEBP · up to 10 MB each</span>
        <input type="file" className="sr-only" multiple accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.jpg,.jpeg,.png,.webp" disabled={processing || saving} onChange={(event) => { void processFiles(event.target.files); event.currentTarget.value = ''; }} />
      </label>

      <div className="grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
        <div className="flex items-center gap-2 rounded-lg bg-white p-3"><FileText size={17} className="text-rose-600" /> PDF / DOCX text extraction</div>
        <div className="flex items-center gap-2 rounded-lg bg-white p-3"><FileSpreadsheet size={17} className="text-emerald-600" /> XLSX / CSV structured import</div>
        <div className="flex items-center gap-2 rounded-lg bg-white p-3"><FileImage size={17} className="text-violet-600" /> Image OCR and attachment</div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-3">
        <p className="text-xs text-slate-600">Prefer a spreadsheet? Start with the prepared question-bank template.</p>
        <button type="button" className={lightButtonClass} onClick={downloadQuestionTemplate}><FileSpreadsheet size={15} /> Download XLSX template</button>
      </div>
      <p className="text-xs leading-5 text-slate-500">Image OCR uses the English language model and downloads it on first use. Text extraction works best with clearly numbered questions and options (A, B, C, D). Scanned PDFs should be uploaded as page images. Embedded diagrams inside PDF/DOCX are not extracted automatically.</p>

      {sourceNames.length > 0 && <div className="rounded-lg bg-white px-3 py-2 text-xs text-slate-600">Selected: {sourceNames.join(', ')}</div>}
      {(processing || status) && <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm text-slate-700">{processing && <LoaderCircle size={16} className="animate-spin text-blue-600" />}{!processing && <CheckCircle2 size={16} className="text-emerald-600" />}{status}</div>}
      {warnings.map((warning) => <div key={warning} className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"><AlertTriangle size={15} className="shrink-0" />{warning}</div>)}
      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}

      {drafts.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-semibold text-slate-900">Review extracted questions ({drafts.length})</h4><p className="text-xs text-slate-500">Correct the extraction, set answer keys and marks. Nothing is saved until you click Add all questions.</p></div></div>
          {drafts.map((question, index) => {
            const questionHasIssue = question.prompt.trim().length < 5 || (question.type !== 'short_answer' && (question.options.length < 2 || (question.type === 'single_choice' ? typeof question.correctAnswer !== 'string' || !question.options.includes(question.correctAnswer) : !Array.isArray(question.correctAnswer) || question.correctAnswer.length === 0 || question.correctAnswer.some((answer) => !question.options.includes(answer)))));
            return (
              <article key={index} className={`space-y-3 rounded-xl border bg-white p-4 ${questionHasIssue ? 'border-amber-300' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2"><span className="text-sm font-bold text-slate-800">Question {index + 1}</span><div className="flex items-center gap-2">{questionHasIssue && <span className="text-xs font-semibold text-amber-700">Needs review</span>}<button type="button" className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => setDrafts((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove question ${index + 1}`}><Trash2 size={15} /></button></div></div>
                <textarea className={inputClass} rows={3} value={question.prompt} onChange={(event) => updateDraft(index, { prompt: event.target.value })} placeholder="Question text" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600">Question type<select className={`${inputClass} mt-1`} value={question.type} onChange={(event) => updateDraft(index, { type: event.target.value as QuestionType, correctAnswer: null })}><option value="single_choice">Single choice</option><option value="multiple_choice">Multiple choice</option><option value="short_answer">Short answer</option></select></label>
                  <label className="text-xs font-semibold text-slate-600">Marks<input className={`${inputClass} mt-1`} type="number" min={1} max={1000} value={question.points} onChange={(event) => updateDraft(index, { points: Math.max(1, Number(event.target.value) || 1) })} /></label>
                </div>
                {question.type !== 'short_answer' && (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-600">Options (one per line)<textarea className={`${inputClass} mt-1`} rows={Math.max(2, Math.min(6, question.options.length || 4))} value={question.options.join('\n')} onChange={(event) => updateDraft(index, { options: event.target.value.split('\n').map((option) => option.trim()).filter(Boolean), correctAnswer: null })} placeholder={'Option A\nOption B\nOption C\nOption D'} /></label>
                    {question.type === 'single_choice' ? (
                      <label className="block text-xs font-semibold text-slate-600">Correct answer<select className={`${inputClass} mt-1`} value={typeof question.correctAnswer === 'string' ? question.correctAnswer : ''} onChange={(event) => updateDraft(index, { correctAnswer: event.target.value || null })}><option value="">Select the correct option…</option>{question.options.map((option, optionIndex) => <option key={`${optionIndex}-${option}`} value={option}>{String.fromCharCode(65 + optionIndex)}. {option}</option>)}</select></label>
                    ) : (
                      <div className="rounded-lg bg-slate-50 p-3"><p className="mb-2 text-xs font-semibold text-slate-600">Select all correct answers</p><div className="grid gap-2 sm:grid-cols-2">{question.options.map((option, optionIndex) => <label key={`${optionIndex}-${option}`} className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={Array.isArray(question.correctAnswer) && question.correctAnswer.includes(option)} onChange={(event) => { const current = Array.isArray(question.correctAnswer) ? question.correctAnswer : []; updateDraft(index, { correctAnswer: event.target.checked ? [...current, option] : current.filter((answer) => answer !== option) }); }} />{String.fromCharCode(65 + optionIndex)}. {option}</label>)}</div></div>
                    )}
                  </div>
                )}
                {question.type === 'short_answer' && <label className="block text-xs font-semibold text-slate-600">Answer key (optional for now)<input className={`${inputClass} mt-1`} value={typeof question.correctAnswer === 'string' ? question.correctAnswer : ''} onChange={(event) => updateDraft(index, { correctAnswer: event.target.value || null })} placeholder="Expected answer" /></label>}
                <label className="block text-xs font-semibold text-slate-600">Explanation (optional)<textarea className={`${inputClass} mt-1`} rows={2} value={question.explanation} onChange={(event) => updateDraft(index, { explanation: event.target.value })} /></label>
                {question.mediaUrls.length > 0 && <div className="flex flex-wrap gap-2">{question.mediaUrls.map((url) => <a key={url} href={url} target="_blank" rel="noreferrer" className="block"><img src={url} alt="Question source image" className="h-20 w-28 rounded-lg border border-slate-200 object-cover" /></a>)}</div>}
              </article>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-blue-100 pt-4"><p className="text-xs text-slate-600">{reviewIssues > 0 ? `${reviewIssues} question(s) need attention before import.` : 'All questions pass the required review checks.'}</p><button type="button" className={buttonClass} disabled={saving || processing || drafts.length === 0 || reviewIssues > 0} onClick={() => void addQuestions()}>{saving ? <><LoaderCircle size={16} className="animate-spin" /> Adding…</> : <><CheckCircle2 size={16} /> Add all {drafts.length} questions</>}</button></div>
        </div>
      )}
    </section>
  );
}
