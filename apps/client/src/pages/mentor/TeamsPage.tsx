import { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Layers,
  Lock,
  Sparkles,
  Star,
  Target,
  UserCheck,
} from 'lucide-react';
import type { SprintStatus } from '@forge-loom/shared-types';
import {
  useAddSprintFeedback,
  useCompleteSprint,
  useMentorTeams,
  useTeamDetails,
} from '../../features/mentor/hooks';
import { Card } from '../../components/ui/Card';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { ProgressDonut } from '../../components/ui/ProgressDonut';
import { PageLoading } from '../../components/ui/PageLoading';
import { MilestoneSubmissionCard } from '../../components/citadel/MilestoneSubmissionCard';
import { apiErrorMessage } from '../../lib/apiErrorMessage';

const CYCLE_SHORT_LABELS = ['Foundations', 'Build & Iterate', 'Launch Prep'];

const STAGE_BADGE: Record<SprintStatus, { tone: BadgeTone; label: string }> = {
  not_started: { tone: 'slate', label: 'Locked' },
  in_progress: { tone: 'blue', label: 'In Progress' },
  submitted: { tone: 'amber', label: 'Submitted' },
  reviewed: { tone: 'purple', label: 'Reviewed' },
  complete: { tone: 'green', label: 'Completed' },
};

export function TeamsPage() {
  const { data: teams, isLoading: teamsLoading } = useMentorTeams();
  const { data: details, isLoading: detailsLoading } = useTeamDetails();
  const addFeedback = useAddSprintFeedback();
  const completeSprint = useCompleteSprint();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSprintId, setSelectedSprintId] = useState<string | null>(null);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [rating, setRating] = useState<number>(5);
  const [actionError, setActionError] = useState<string | null>(null);

  const selectedTeam = teams?.find((t) => t.id === selectedId) ?? teams?.[0];
  const detail = selectedTeam ? details?.[selectedTeam.id] : undefined;

  const activeSprint =
    detail?.sprints.find((s) => s.id === selectedSprintId) ??
    detail?.sprints.find((s) => s.id === detail.currentSprintId) ??
    detail?.sprints[0];

  const activeSubmissions =
    activeSprint && detail ? (detail.submissionsBySprintId[activeSprint.id] ?? []) : [];

  if (teamsLoading || detailsLoading || !teams) {
    return <PageLoading variant="split" label="Loading Citadel teams…" />;
  }

  async function handleSubmitFeedback() {
    if (!activeSprint) return;
    const trimmedComment = feedbackComment.trim();
    if (!trimmedComment) {
      setActionError('Please enter feedback comments before approving the review.');
      return;
    }
    setActionError(null);
    try {
      await addFeedback.mutateAsync({
        sprintId: activeSprint.id,
        comment: trimmedComment,
        rating,
      });
      setFeedbackComment('');
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Could not submit feedback. Please try again.'));
    }
  }

  async function handleMarkComplete() {
    if (!activeSprint) return;
    setActionError(null);
    try {
      await completeSprint.mutateAsync(activeSprint.id);
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Could not mark this sprint complete.'));
    }
  }

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">Teams Assigned</h1>
      <p className="mb-6 text-sm text-slate-500">Your Citadel teams and their sprint progress.</p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-0">
          <div className="flex flex-col divide-y divide-slate-100 p-4">
            {teams.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-400">No Citadel teams assigned yet.</p>
            )}
            {teams.map((team) => (
              <button
                key={team.id}
                type="button"
                onClick={() => {
                  setSelectedId(team.id);
                  setSelectedSprintId(null);
                  setFeedbackComment('');
                  setActionError(null);
                }}
                className={`flex items-center gap-4 py-4 text-left first:pt-0 last:pb-0 ${
                  (selectedTeam?.id ?? teams[0]?.id) === team.id ? 'text-blue-700' : ''
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-sm font-semibold text-blue-700">
                  {team.letter}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-slate-900">{team.name}</p>
                    {team.hasPendingSubmission && <Badge tone="amber">Review Needed</Badge>}
                  </div>
                  <p className="text-xs text-slate-500">{team.memberCount} Students</p>
                </div>
                <span className="w-10 text-right text-xs text-slate-500">
                  {team.progressPercent}%
                </span>
              </button>
            ))}
          </div>
        </Card>

        {detail && selectedTeam && (
          <Card>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">{detail.name}</h2>
                  {detail.investorAccessGranted && (
                    <Badge tone="green">
                      <Sparkles size={11} className="mr-1" /> Investor Access
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-slate-500">{detail.currentSprint}</p>
              </div>
              <ProgressDonut percent={selectedTeam.progressPercent} size={64} strokeWidth={7} />
            </div>

            <div className="mb-3 flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              <Target size={16} className="shrink-0 text-slate-400" /> {detail.problemStatementTitle}
            </div>

            <div className="mb-4 flex items-center gap-2 text-sm text-slate-600">
              <UserCheck size={16} className="text-slate-400" /> Trainer: {detail.trainerName}
            </div>

            <div className="mb-4">
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="text-slate-700">Overall Sprint Progress</span>
                <span className="text-slate-500">{selectedTeam.progressPercent}%</span>
              </div>
              <ProgressBar percent={selectedTeam.progressPercent} />
            </div>

            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Layers size={14} /> Team Members
            </h3>
            <div className="mb-5 flex flex-col divide-y divide-slate-100">
              {detail.members.map((member) => (
                <div
                  key={member.name}
                  className="flex items-center justify-between py-2 first:pt-0 last:pb-0"
                >
                  <span className="text-sm text-slate-800">{member.name}</span>
                  <span className="text-xs text-slate-400">{member.role}</span>
                </div>
              ))}
            </div>

            {detail.sprints.length > 0 && (
              <div className="border-t border-slate-100 pt-4">
                <h3 className="mb-2.5 text-sm font-semibold text-slate-900">
                  3-Cycle Sprint Timeline
                </h3>
                <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {detail.sprints.map((sprint) => {
                    const stage = STAGE_BADGE[sprint.status] ?? STAGE_BADGE.not_started;
                    const isSelectedCycle = activeSprint?.id === sprint.id;
                    const subCount = (detail.submissionsBySprintId[sprint.id] ?? []).length;
                    return (
                      <button
                        key={sprint.id}
                        type="button"
                        onClick={() => {
                          setSelectedSprintId(sprint.id);
                          setFeedbackComment('');
                          setActionError(null);
                        }}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          isSelectedCycle
                            ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-200'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-slate-900">
                            Cycle {sprint.cycleNumber}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {sprint.progressPercent}%
                          </span>
                        </div>
                        <p className="mb-2 truncate text-[11px] text-slate-500">
                          {CYCLE_SHORT_LABELS[sprint.cycleNumber - 1] ?? 'Sprint'}
                        </p>
                        <div className="flex items-center justify-between gap-1">
                          <Badge tone={stage.tone}>{stage.label}</Badge>
                          {subCount > 0 && (
                            <span className="text-[10px] font-medium text-slate-500">
                              {subCount} sub
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {activeSprint && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            Cycle {activeSprint.cycleNumber} ·{' '}
                            {CYCLE_SHORT_LABELS[activeSprint.cycleNumber - 1] ?? 'Sprint'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {new Date(activeSprint.startDate).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                            })}{' '}
                            –{' '}
                            {new Date(activeSprint.endDate).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </p>
                        </div>
                        <Badge tone={STAGE_BADGE[activeSprint.status].tone}>
                          {STAGE_BADGE[activeSprint.status].label}
                        </Badge>
                      </div>

                      {activeSprint.tasks.length > 0 ? (
                        <div className="space-y-1.5">
                          {activeSprint.tasks.map((task, idx) => {
                            const done = task.status === 'completed';
                            return (
                              <div
                                key={`${task.title}-${idx}`}
                                className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs border border-slate-100"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  {done ? (
                                    <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                                  ) : task.status === 'in_progress' ? (
                                    <Clock size={13} className="shrink-0 text-blue-600" />
                                  ) : (
                                    <Circle size={13} className="shrink-0 text-slate-300" />
                                  )}
                                  <span
                                    className={`truncate ${
                                      done ? 'text-slate-400 line-through' : 'text-slate-700'
                                    }`}
                                  >
                                    {task.title}
                                  </span>
                                </span>
                                <span className="ml-2 shrink-0 text-[10px] text-slate-400">
                                  {task.dueDate
                                    ? new Date(task.dueDate).toLocaleDateString('en-US', {
                                        month: 'short',
                                        day: 'numeric',
                                      })
                                    : ''}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs italic text-slate-400">
                          No tasks added to this sprint cycle yet.
                        </p>
                      )}
                    </div>

                    {activeSubmissions.length > 0 && (
                      <div className="space-y-3">
                        {activeSubmissions.map((submission) => (
                          <MilestoneSubmissionCard
                            key={submission.id}
                            submission={submission}
                            cycleNumber={activeSprint.cycleNumber}
                          />
                        ))}
                      </div>
                    )}

                    {actionError && <p className="text-xs text-red-600">{actionError}</p>}

                    {activeSprint.status === 'submitted' && (
                      <div>
                        <h3 className="mb-2 text-sm font-semibold text-slate-900">
                          Review Cycle {activeSprint.cycleNumber} Submission
                        </h3>
                        <textarea
                          value={feedbackComment}
                          onChange={(e) => setFeedbackComment(e.target.value)}
                          rows={3}
                          placeholder="Leave feedback on the submitted deliverables and milestone…"
                          className="mb-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />

                        <div className="mb-3 flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-600">
                            Milestone Rating:
                          </span>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setRating(star)}
                                className="p-0.5 text-amber-400 transition hover:scale-110"
                              >
                                <Star
                                  size={16}
                                  className={
                                    star <= rating
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-slate-200'
                                  }
                                />
                              </button>
                            ))}
                          </div>
                        </div>

                        <Button
                          className="w-full"
                          onClick={handleSubmitFeedback}
                          disabled={addFeedback.isPending}
                        >
                          {addFeedback.isPending ? 'Submitting…' : 'Submit Feedback & Approve Review'}
                        </Button>
                      </div>
                    )}

                    {activeSprint.status === 'reviewed' && (
                      <div>
                        <Badge tone="amber">Reviewed — ready to complete</Badge>
                        <Button
                          className="mt-2 w-full"
                          onClick={handleMarkComplete}
                          disabled={completeSprint.isPending}
                        >
                          {completeSprint.isPending ? 'Completing…' : 'Mark Sprint Complete'}
                        </Button>
                      </div>
                    )}

                    {activeSprint.status === 'in_progress' && (
                      <p className="text-xs text-slate-400">
                        Waiting on the team to submit this sprint&apos;s milestone.
                      </p>
                    )}

                    {activeSprint.status === 'complete' && (
                      <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <CheckCircle2 size={14} /> Cycle {activeSprint.cycleNumber} completed and verified.
                      </div>
                    )}

                    {activeSprint.status === 'not_started' && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-400">
                        <Lock size={13} /> Unlocks once the previous sprint cycle is completed.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
