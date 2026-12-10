import { useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCode,
  MessageSquare,
  Pencil,
  Star,
  X,
} from 'lucide-react';
import type { MilestoneSubmissionDto } from '@forge-loom/shared-types';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { parseAndValidateHttpUrls } from '../../lib/formValidation';

interface MilestoneSubmissionCardProps {
  submission: MilestoneSubmissionDto;
  cycleNumber?: number;
  canEdit?: boolean;
  isSavingEdit?: boolean;
  onSaveEdit?: (input: {
    submissionId: string;
    artifactUrls: string[];
    demoDate: string | null;
  }) => Promise<void>;
}

/**
 * Reusable milestone card showing deliverable artifact links, demo date,
 * mentor feedback, and optional inline deliverable editing before review lock.
 */
export function MilestoneSubmissionCard({
  submission,
  cycleNumber,
  canEdit = false,
  isSavingEdit = false,
  onSaveEdit,
}: MilestoneSubmissionCardProps) {
  const hasFeedback = submission.mentorFeedback.length > 0;
  const [editing, setEditing] = useState(false);
  const [urlsText, setUrlsText] = useState(submission.artifactUrls.join('\n'));
  const [demoDate, setDemoDate] = useState(submission.demoDate ? submission.demoDate.slice(0, 10) : '');
  const [editError, setEditError] = useState<string | null>(null);

  function startEditing() {
    setUrlsText(submission.artifactUrls.join('\n'));
    setDemoDate(submission.demoDate ? submission.demoDate.slice(0, 10) : '');
    setEditError(null);
    setEditing(true);
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!onSaveEdit) return;
    const { urls, invalidUrls } = parseAndValidateHttpUrls(urlsText);
    if (invalidUrls.length > 0) {
      setEditError(`Enter valid http:// or https:// links (invalid: ${invalidUrls[0]}).`);
      return;
    }
    if (urls.length === 0) {
      setEditError('Please provide at least one deliverable link.');
      return;
    }
    if (demoDate && Number.isNaN(new Date(`${demoDate}T12:00:00`).getTime())) {
      setEditError('Please choose a valid demo date.');
      return;
    }
    setEditError(null);
    try {
      await onSaveEdit({
        submissionId: submission.id,
        artifactUrls: urls,
        demoDate: demoDate ? new Date(`${demoDate}T12:00:00`).toISOString() : null,
      });
      setEditing(false);
    } catch (err) {
      setEditError(
        apiErrorMessage(err, 'Could not update deliverable links. Please try again.')
      );
    }
  }

  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
            <FileCode size={14} />
          </span>
          <div>
            <p className="text-xs font-semibold text-slate-900">
              {cycleNumber ? `Sprint ${cycleNumber} Milestone Submission` : 'Milestone Deliverables'}
            </p>
            <p className="text-[11px] text-slate-500">
              Submitted{' '}
              {new Date(submission.createdAt).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {submission.demoDate && (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              <Calendar size={11} className="text-slate-400" />
              Demo {new Date(submission.demoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
            </span>
          )}
          {hasFeedback ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 size={11} /> Reviewed
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
              <Clock size={11} /> Awaiting Review
            </span>
          )}
          {canEdit && onSaveEdit && !editing && (
            <button
              type="button"
              onClick={startEditing}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700 cursor-pointer"
            >
              <Pencil size={11} /> Edit Links
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          noValidate
          className="space-y-3 rounded-lg border border-blue-100 bg-white p-3"
        >
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              Deliverable URLs (one per line or comma-separated)
            </label>
            <textarea
              rows={2}
              required
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              placeholder="https://github.com/..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Demo Date (optional)
              </label>
              <input
                type="date"
                value={demoDate}
                onChange={(e) => setDemoDate(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <X size={12} /> Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="inline-flex items-center gap-1 rounded-lg bg-[#2161F5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                <Check size={12} /> {isSavingEdit ? 'Saving…' : 'Save Links'}
              </button>
            </div>
          </div>
          {editError && <p className="text-xs text-rose-600">{editError}</p>}
        </form>
      ) : submission.artifactUrls.length > 0 ? (
        <div className="space-y-1.5">
          {submission.artifactUrls.map((url, idx) => (
            <a
              key={`${url}-${idx}`}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-blue-600 transition hover:border-blue-300 hover:bg-blue-50/70"
            >
              <span className="truncate pr-2 font-medium">{url}</span>
              <ExternalLink
                size={12}
                className="shrink-0 text-slate-400 transition group-hover:text-blue-600"
              />
            </a>
          ))}
        </div>
      ) : (
        <p className="text-xs italic text-slate-400">No artifact URLs attached.</p>
      )}

      {hasFeedback && (
        <div className="mt-3 space-y-2 border-t border-slate-200/70 pt-3">
          {submission.mentorFeedback.map((fb, idx) => (
            <div
              key={`${fb.createdAt}-${idx}`}
              className="rounded-lg border border-blue-100/80 bg-white p-3"
            >
              <div className="mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <MessageSquare size={12} className="text-blue-600" /> Mentor Feedback
                </span>
                <div className="flex items-center gap-2">
                  {fb.rating !== undefined && (
                    <span className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }, (_, starIdx) => (
                        <Star
                          key={starIdx}
                          size={11}
                          className={
                            starIdx < fb.rating!
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-200'
                          }
                        />
                      ))}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-400">
                    {new Date(fb.createdAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{fb.comment}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
