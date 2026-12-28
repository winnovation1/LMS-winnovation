import { useEffect, useState, type FormEvent } from 'react';
import type { CourseSessionDto } from '@forge-loom/shared-types';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { ApiClientError } from '../../lib/apiClient';
import { LABEL_CLASS, TEXTAREA_CLASS } from '../../components/ui/PageHeader';
import { useCreateAssessmentFor, useUploadFile } from '../batches/api';
import { errorText } from '../batches/errorText';
import { MAX_UPLOAD_MB } from '../batches/api';

const PUBLISH_ERROR_FALLBACK = 'The class assignment could not be published.';

export function classWorkPublishErrorText(error: unknown): string {
  if (error instanceof ApiClientError && error.status >= 500 && error.message.trim()) {
    return error.message;
  }
  return errorText(error, PUBLISH_ERROR_FALLBACK);
}

export function ClassWorkModal({
  courseId,
  session,
  onClose,
}: {
  courseId: string;
  session: CourseSessionDto | null;
  onClose: () => void;
}) {
  const create = useCreateAssessmentFor();
  const upload = useUploadFile();
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [paper, setPaper] = useState<File | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setTitle(session ? `${session.title?.trim() || `Day ${session.dayNumber}`} Assignment` : '');
    setInstructions('');
    setDueDate('');
    setMaxScore('100');
    setPaper(null);
    setError('');
  }, [session?.id]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!session?.endsAt || !paper) {
      setError('Choose a PDF question paper.');
      return;
    }
    if (new Date(dueDate).getTime() <= Date.now()) {
      setError('Choose a future due date and time.');
      return;
    }
    setError('');
    try {
      const file = await upload.mutateAsync({
        file: paper,
        folder: 'assessments',
        pdfOnly: true,
      });
      await create.mutateAsync({
        courseId,
        courseSessionId: session.id,
        title: title.trim(),
        type: 'assignment',
        scheduledDate: session.endsAt,
        dueDate: new Date(dueDate).toISOString(),
        instructions: instructions.trim() || null,
        maxScore: Number(maxScore),
        attachmentUrl: file.url,
      });
      onClose();
      setTitle('');
      setInstructions('');
      setDueDate('');
      setMaxScore('100');
      setPaper(null);
    } catch (submitError) {
      setError(classWorkPublishErrorText(submitError));
    }
  }

  const busy = upload.isPending || create.isPending;
  return (
    <Modal open={Boolean(session)} onClose={() => !busy && onClose()}>
      {session && (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Publish class assignment · Day {session.dayNumber}
            </h2>
            <p className="text-xs text-slate-500">The enrolled students will receive a notification.</p>
          </div>
          <div>
            <label className={LABEL_CLASS}>Title</label>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={160} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Instructions</label>
            <textarea
              className={TEXTAREA_CLASS}
              rows={3}
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
              maxLength={5000}
            />
          </div>
          <div>
            <label className={LABEL_CLASS}>Question paper (PDF)</label>
            <input
              type="file"
              accept=".pdf,application/pdf"
              required
              onChange={(event) => setPaper(event.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
            <p className="mt-1 text-[11px] text-slate-500">PDF only · up to {MAX_UPLOAD_MB} MB</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLASS}>Due date and time</label>
              <Input type="datetime-local" value={dueDate} onChange={(event) => setDueDate(event.target.value)} required />
            </div>
            <div>
              <label className={LABEL_CLASS}>Marks</label>
              <Input
                type="number"
                min={1}
                max={1000}
                step={1}
                value={maxScore}
                onChange={(event) => setMaxScore(event.target.value)}
                required
              />
            </div>
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !title.trim() || !paper}>
              {upload.isPending ? 'Uploading PDF…' : create.isPending ? 'Publishing…' : 'Publish assignment'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
