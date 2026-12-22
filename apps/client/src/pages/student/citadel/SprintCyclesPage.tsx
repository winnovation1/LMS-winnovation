import { useMemo, useState, type FormEvent } from 'react';
import { CalendarRange, CheckCircle2, Circle, Clock, Plus, Trash2, Users } from 'lucide-react';
import {
  useReplaceSprintTasks,
  useSprints,
  useSubmitMilestone,
  useUpdateMilestoneSubmission,
} from '../../../features/student/hooks';
import type { Sprint, SprintStatus, SprintTask } from '../../../features/student/types';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { ProgressDonut } from '../../../components/ui/ProgressDonut';
import { Tabs } from '../../../components/ui/Tabs';
import { PageLoading } from '../../../components/ui/PageLoading';
import { Modal } from '../../../components/ui/Modal';
import { MilestoneSubmissionCard } from '../../../components/citadel/MilestoneSubmissionCard';
import { CitadelSubNav } from './CitadelSubNav';
import { apiErrorMessage } from '../../../lib/apiErrorMessage';
import { parseAndValidateHttpUrls } from '../../../lib/formValidation';

type TabValue = 'all' | SprintStatus;

const TABS: { value: TabValue; label: string }[] = [
  { value: 'all', label: 'All Sprints' },
  { value: 'in_progress', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'upcoming', label: 'Upcoming' },
];

const RAW_STATUS_BADGE: Record<
  Sprint['rawStatus'],
  { tone: 'blue' | 'green' | 'amber' | 'slate'; label: string }
> = {
  not_started: { tone: 'slate', label: 'Upcoming' },
  in_progress: { tone: 'blue', label: 'In Progress' },
  submitted: { tone: 'amber', label: 'Submitted' },
  reviewed: { tone: 'amber', label: 'Reviewed' },
  complete: { tone: 'green', label: 'Completed' },
};

const NEXT_TASK_STATUS: Record<SprintTask['status'], SprintTask['status']> = {
  pending: 'in_progress',
  in_progress: 'completed',
  completed: 'pending',
};

const TASK_STATUS_ICON = {
  completed: <CheckCircle2 size={16} className="text-green-600" />,
  in_progress: <Clock size={16} className="shrink-0 text-blue-600" />,
  pending: <Circle size={16} className="text-slate-300" />,
};

export function SprintCyclesPage() {
  const { data: sprints, isLoading } = useSprints();
  const submitMilestone = useSubmitMilestone();
  const updateSubmission = useUpdateMilestoneSubmission();
  const replaceTasks = useReplaceSprintTasks();
  const [tab, setTab] = useState<TabValue>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [artifactUrlsText, setArtifactUrlsText] = useState('');
  const [demoDate, setDemoDate] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [addingTask, setAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [taskError, setTaskError] = useState<string | null>(null);

  const sprintList = useMemo(() => sprints ?? [], [sprints]);
  const filtered = useMemo(() => {
    return tab === 'all' ? sprintList : sprintList.filter((s) => s.status === tab);
  }, [sprintList, tab]);

  const selected: Sprint | undefined =
    sprintList.find((s) => s.id === selectedId) ??
    sprintList.find((s) => s.status === 'in_progress') ??
    sprintList[0];

  if (isLoading) {
    return <PageLoading />;
  }

  const canEditTasks =
    selected?.rawStatus === 'in_progress' || selected?.rawStatus === 'submitted';

  async function saveTasksList(nextTasks: SprintTask[]) {
    if (!selected) return;
    setTaskError(null);
    try {
      await replaceTasks.mutateAsync({
        sprintId: selected.id,
        tasks: nextTasks.map((task) => ({
          title: task.title,
          status: task.status,
          dueDate: task.dueDate,
        })),
      });
    } catch {
      setTaskError('Could not update sprint tasks. Please try again.');
    }
  }

  async function handleCycleTask(index: number) {
    if (!selected || !canEditTasks) return;
    const nextTasks = selected.tasks.map((task, idx) =>
      idx === index ? { ...task, status: NEXT_TASK_STATUS[task.status] } : task
    );
    await saveTasksList(nextTasks);
  }

  async function handleDeleteTask(index: number) {
    if (!selected || !canEditTasks) return;
    const nextTasks = selected.tasks.filter((_, idx) => idx !== index);
    await saveTasksList(nextTasks);
  }

  async function handleAddTask(event: FormEvent) {
    event.preventDefault();
    if (!selected || !canEditTasks) return;
    const trimmedTitle = newTaskTitle.trim();
    if (!trimmedTitle) {
      setTaskError('Please enter a task title.');
      return;
    }
    let dueIso: string;
    if (newTaskDueDate) {
      const parsedDue = new Date(`${newTaskDueDate}T12:00:00`);
      if (Number.isNaN(parsedDue.getTime())) {
        setTaskError('Please enter a valid due date.');
        return;
      }
      dueIso = parsedDue.toISOString();
    } else {
      dueIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    }

    const nextTasks: SprintTask[] = [
      ...selected.tasks,
      {
        title: trimmedTitle,
        status: 'pending',
        dueDate: dueIso,
        dueLabel: new Date(dueIso).toLocaleDateString(),
      },
    ];
    await saveTasksList(nextTasks);
    setNewTaskTitle('');
    setNewTaskDueDate('');
    setAddingTask(false);
  }

  async function handleSubmitMilestone() {
    if (!selected) return;
    const { urls, invalidUrls } = parseAndValidateHttpUrls(artifactUrlsText);
    if (invalidUrls.length > 0) {
      setSubmitError(`Enter valid http:// or https:// links (invalid: ${invalidUrls[0]}).`);
      return;
    }
    if (urls.length === 0) {
      setSubmitError('Please provide at least one deliverable link (https://...).');
      return;
    }
    if (demoDate && Number.isNaN(new Date(`${demoDate}T12:00:00`).getTime())) {
      setSubmitError('Please choose a valid demo date.');
      return;
    }

    setSubmitError(null);
    try {
      await submitMilestone.mutateAsync({
        sprintId: selected.id,
        artifactUrls: urls,
        demoDate: demoDate ? new Date(`${demoDate}T12:00:00`).toISOString() : undefined,
      });
      setSubmitOpen(false);
      setArtifactUrlsText('');
      setDemoDate('');
    } catch (err) {
      setSubmitError(
        apiErrorMessage(err, 'Could not submit this milestone. Please try again.')
      );
    }
  }

  return (
    <div>
      <CitadelSubNav />
      <h1 className="mb-1 text-xl font-semibold text-slate-900">Sprint Cycles</h1>
      <p className="mb-6 text-sm text-slate-500">Plan, execute and complete sprint cycles.</p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-0">
          <div className="px-4 pt-2">
            <Tabs tabs={TABS} value={tab} onChange={setTab} />
          </div>
          <div className="flex flex-col divide-y divide-slate-100 p-4">
            {filtered.map((sprint) => {
              const badge = RAW_STATUS_BADGE[sprint.rawStatus];
              const isSelected = selected?.id === sprint.id;
              return (
                <button
                  key={sprint.id}
                  type="button"
                  onClick={() => setSelectedId(sprint.id)}
                  className={`flex items-center justify-between gap-3 py-4 text-left first:pt-0 last:pb-0 ${
                    isSelected ? 'text-blue-700' : ''
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{sprint.title}</p>
                    <p className="text-xs text-slate-500">{sprint.phase}</p>
                    <p className="text-xs text-slate-400">{sprint.dateRangeLabel}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                    <span className="text-xs font-medium text-slate-500">
                      {sprint.progressPercent}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {selected && (
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <Badge tone={RAW_STATUS_BADGE[selected.rawStatus].tone}>
                  {RAW_STATUS_BADGE[selected.rawStatus].label}
                </Badge>
                <h2 className="mt-2 text-lg font-semibold text-slate-900">{selected.title}</h2>
                <p className="text-sm text-slate-500">{selected.phase}</p>
              </div>
              <ProgressDonut percent={selected.progressPercent} size={72} strokeWidth={8} />
            </div>

            <div className="mb-6 grid grid-cols-3 gap-3 border-y border-slate-100 py-4 text-center text-sm">
              <div>
                <p className="flex items-center justify-center gap-1 font-semibold text-slate-900">
                  <CalendarRange size={14} /> {selected.dateRangeLabel.split('–')[0]?.trim()}
                </p>
                <p className="text-xs text-slate-500">Duration</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">
                  {selected.tasks.filter((t) => t.status === 'completed').length}/
                  {selected.tasks.length}
                </p>
                <p className="text-xs text-slate-500">Tasks Completed</p>
              </div>
              <div>
                <p className="flex items-center justify-center gap-1 font-semibold text-slate-900">
                  <Users size={14} /> {selected.teamMembers}
                </p>
                <p className="text-xs text-slate-500">Team Members</p>
              </div>
            </div>

            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Sprint Tasks</h3>
              {canEditTasks && (
                <button
                  type="button"
                  onClick={() => setAddingTask((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 cursor-pointer"
                >
                  <Plus size={12} /> {addingTask ? 'Close' : 'Add Task'}
                </button>
              )}
            </div>

            {addingTask && canEditTasks && (
              <form
                onSubmit={handleAddTask}
                noValidate
                className="mb-3 flex flex-col gap-2 rounded-xl border border-blue-100 bg-blue-50/50 p-3 sm:flex-row sm:items-end"
              >
                <div className="flex-1">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Task title
                  </label>
                  <Input
                    required
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="e.g. Build Sprint REST endpoint"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Due date
                  </label>
                  <Input
                    type="date"
                    value={newTaskDueDate}
                    onChange={(e) => setNewTaskDueDate(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={replaceTasks.isPending} className="shrink-0">
                  {replaceTasks.isPending ? 'Adding…' : 'Add'}
                </Button>
              </form>
            )}

            {taskError && <p className="mb-2 text-xs text-red-600">{taskError}</p>}

            {selected.tasks.length === 0 && (
              <p className="text-sm text-slate-400">
                {canEditTasks
                  ? 'No sprint tasks added yet — click Add Task to plan your deliverables.'
                  : "Tasks haven't been set yet."}
              </p>
            )}
            <div className="flex flex-col divide-y divide-slate-100">
              {selected.tasks.map((task, idx) => (
                <div
                  key={`${task.title}-${idx}`}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <button
                    type="button"
                    disabled={!canEditTasks}
                    onClick={() => handleCycleTask(idx)}
                    title={canEditTasks ? 'Click to toggle status (Pending → In Progress → Completed)' : undefined}
                    className={`flex items-center gap-2 text-left text-sm ${
                      canEditTasks ? 'cursor-pointer hover:text-blue-700' : 'cursor-default'
                    } ${task.status === 'completed' ? 'text-slate-400 line-through' : 'text-slate-700'}`}
                  >
                    {TASK_STATUS_ICON[task.status]} <span>{task.title}</span>
                    {task.status === 'in_progress' && (
                      <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                        In Progress
                      </span>
                    )}
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">{task.dueLabel}</span>
                    {canEditTasks && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(idx)}
                        disabled={replaceTasks.isPending}
                        title="Remove task"
                        className="rounded p-1 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {selected.rawStatus === 'in_progress' && (
              <div className="mt-4 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
                Complete your tasks and submit your deliverable links when ready for mentor review.
              </div>
            )}

            {selected.rawStatus === 'submitted' && (
              <div className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                Milestone submitted! Your mentor will review your deliverables and share feedback next.
              </div>
            )}

            {selected.rawStatus === 'reviewed' && (
              <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
                Your mentor has reviewed this milestone! Once they mark the cycle complete, your next sprint will unlock.
              </div>
            )}

            {selected.submissions.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">Milestone Cards</h3>
                <div className="space-y-3">
                  {selected.submissions.map((submission) => (
                    <MilestoneSubmissionCard
                      key={submission.id}
                      submission={submission}
                      cycleNumber={selected.cycleNumber}
                      canEdit={
                        selected.rawStatus === 'submitted' || selected.rawStatus === 'in_progress'
                      }
                      isSavingEdit={updateSubmission.isPending}
                      onSaveEdit={async (payload) => {
                        await updateSubmission.mutateAsync({
                          sprintId: selected.id,
                          ...payload,
                        });
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {selected.canSubmitMilestone && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  setSubmitError(null);
                  setSubmitOpen(true);
                }}
              >
                Submit Milestone
              </Button>
            )}
          </Card>
        )}
      </div>

      <Modal open={submitOpen} onClose={() => setSubmitOpen(false)}>
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Submit Milestone</h2>
        <p className="mb-4 text-sm text-slate-500">
          Share your artifact links and, if you have one, a demo date. Your mentor will review it
          next.
        </p>
        <label className="mb-1 block text-sm font-medium text-slate-700">
          Artifact links (comma-separated)
        </label>
        <Input
          className="mb-3"
          value={artifactUrlsText}
          onChange={(e) => setArtifactUrlsText(e.target.value)}
          placeholder="https://github.com/..., https://figma.com/..."
        />
        <label className="mb-1 block text-sm font-medium text-slate-700">
          Demo date (optional)
        </label>
        <Input
          type="date"
          className="mb-4"
          value={demoDate}
          onChange={(e) => setDemoDate(e.target.value)}
        />
        {submitError && <p className="mb-3 text-sm text-red-600">{submitError}</p>}
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => setSubmitOpen(false)}>
            Cancel
          </Button>
          <Button
            className="flex-1"
            onClick={handleSubmitMilestone}
            disabled={submitMilestone.isPending}
          >
            {submitMilestone.isPending ? 'Submitting…' : 'Submit'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
