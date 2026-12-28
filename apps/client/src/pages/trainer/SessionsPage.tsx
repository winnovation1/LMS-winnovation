import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck,
  ClipboardCheck,
  Clock3,
  ExternalLink,
  Laptop,
  Pencil,
  Plus,
  Video,
} from 'lucide-react';
import type { CourseSessionDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState, LABEL_CLASS, PageHeader, SELECT_CLASS, TEXTAREA_CLASS } from '../../components/ui/PageHeader';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageLoading } from '../../components/ui/PageLoading';
import { apiRequest } from '../../lib/apiClient';
import { useTeachingCourses } from '../../features/trainer/hooks';
import { formatDate } from '../../features/batches/format';

const STATUS_TONE = {
  scheduled: 'blue',
  completed: 'green',
  cancelled: 'red',
} as const;

type ClassMode = 'offline' | 'live_online';

interface ClassFormState {
  courseId: string;
  title: string;
  scheduledDate: string;
  endsAt: string;
  mode: ClassMode;
  meetingLink: string;
  description: string;
}

interface ClassPayload {
  title: string;
  scheduledDate: string;
  endsAt: string | null;
  mode: ClassMode;
  meetingLink: string | null;
  description: string | null;
}

interface ClassListItem extends CourseSessionDto {
  courseTitle: string;
}

function toLocalDateTimeInput(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function makeEmptyForm(courseId = '', mode: ClassMode = 'offline'): ClassFormState {
  const start = new Date(Date.now() + 60 * 60 * 1000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  return {
    courseId,
    title: '',
    scheduledDate: toLocalDateTimeInput(start),
    endsAt: toLocalDateTimeInput(end),
    mode,
    meetingLink: '',
    description: '',
  };
}

function timeLabel(value: string): string {
  return new Date(value).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SessionsPage() {
  const [searchParams] = useSearchParams();
  const showTodayOnly = searchParams.get('date') === 'today';
  const queryClient = useQueryClient();
  const { data: courses = [], isLoading } = useTeachingCourses();
  const sessionQueries = useQueries({
    queries: courses.map((course) => ({
      queryKey: ['trainer', 'sessions', course.id],
      queryFn: () =>
        apiRequest<{ sessions: CourseSessionDto[] }>(
          `/api/courses/${course.id}/sessions`
        ).then((response) => response.sessions),
    })),
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClassListItem | null>(null);
  const [form, setForm] = useState<ClassFormState>(() => makeEmptyForm());
  const [formError, setFormError] = useState('');

  function refreshSessions(courseId: string) {
    void queryClient.invalidateQueries({
      queryKey: ['trainer', 'sessions', courseId],
    });
  }

  const createClass = useMutation({
    mutationFn: (input: { courseId: string; payload: ClassPayload }) =>
      apiRequest<{ session: CourseSessionDto }>(
        `/api/courses/${input.courseId}/sessions`,
        {
          method: 'POST',
          body: input.payload,
        }
      ),
    onSuccess: (_result, variables) => {
      refreshSessions(variables.courseId);
      void queryClient.invalidateQueries({ queryKey: ['trainer', 'sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['trainer', 'dashboard-stats'] });
      setFormOpen(false);
    },
  });

  const updateClass = useMutation({
    mutationFn: (input: {
      courseId: string;
      sessionId: string;
      payload: Partial<ClassPayload> & {
        status?: 'completed' | 'cancelled';
        cancelReason?: string;
      };
    }) =>
      apiRequest<{ session: CourseSessionDto }>(
        `/api/sessions/${input.sessionId}`,
        {
          method: 'PATCH',
          body: input.payload,
        }
      ),
    onSuccess: (_result, variables) => {
      refreshSessions(variables.courseId);
      void queryClient.invalidateQueries({ queryKey: ['trainer', 'sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['trainer', 'dashboard-stats'] });
      setFormOpen(false);
    },
  });

  if (isLoading || sessionQueries.some((query) => query.isLoading)) {
    return <PageLoading />;
  }

  const allClasses: ClassListItem[] = courses.flatMap((course, index) =>
    (sessionQueries[index]?.data ?? []).map((session) => ({
      ...session,
      courseTitle: course.title,
    }))
  );

  allClasses.sort(
    (a, b) =>
      new Date(a.scheduledDate).getTime() -
      new Date(b.scheduledDate).getTime()
  );

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const todaysClasses = allClasses.filter(
    (session) =>
      new Date(session.scheduledDate).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === today &&
      session.status !== 'cancelled'
  );
  const visibleClasses = showTodayOnly ? todaysClasses : allClasses;

  function openCreateForm() {
    const firstCourse = courses[0];
    const mode: ClassMode =
      firstCourse?.deliveryMode === 'online' ? 'live_online' : 'offline';

    setEditing(null);
    setForm(makeEmptyForm(firstCourse?.id ?? '', mode));
    setFormError('');
    setFormOpen(true);
  }

  function openEditForm(session: ClassListItem) {
    setEditing(session);
    setForm({
      courseId: session.courseId,
      title: session.title ?? `Day ${session.dayNumber}`,
      scheduledDate: toLocalDateTimeInput(session.scheduledDate),
      endsAt: session.endsAt ? toLocalDateTimeInput(session.endsAt) : '',
      mode: session.mode === 'live_online' ? 'live_online' : 'offline',
      meetingLink: session.meetingLink ?? '',
      description: session.description ?? '',
    });
    setFormError('');
    setFormOpen(true);
  }

  function changeCourse(courseId: string) {
    const selected = courses.find((course) => course.id === courseId);
    setForm((current) => ({
      ...current,
      courseId,
      mode: selected?.deliveryMode === 'online' ? 'live_online' : 'offline',
    }));
  }

  async function handleSaveClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');

    if (!form.courseId) {
      setFormError('Select a course.');
      return;
    }
    if (form.title.trim().length < 2) {
      setFormError('Enter a class title.');
      return;
    }
    if (!form.scheduledDate || !form.endsAt) {
      setFormError('Select both class start and end time.');
      return;
    }
    if (new Date(form.endsAt).getTime() <= new Date(form.scheduledDate).getTime()) {
      setFormError('Class end time must be after its start time.');
      return;
    }
    if (form.mode === 'live_online' && !form.meetingLink.trim()) {
      setFormError('Add the meeting/joining link for an online class.');
      return;
    }
    if (
      form.meetingLink.trim() &&
      !/^https?:\/\/\S+$/i.test(form.meetingLink.trim())
    ) {
      setFormError('Enter a complete meeting link starting with https://');
      return;
    }

    const payload: ClassPayload = {
      title: form.title.trim(),
      scheduledDate: new Date(form.scheduledDate).toISOString(),
      endsAt: new Date(form.endsAt).toISOString(),
      mode: form.mode,
      meetingLink: form.meetingLink.trim() || null,
      description: form.description.trim() || null,
    };

    try {
      if (editing) {
        await updateClass.mutateAsync({
          courseId: editing.courseId,
          sessionId: editing.id,
          payload,
        });
      } else {
        await createClass.mutateAsync({
          courseId: form.courseId,
          payload,
        });
      }
    } catch {
      setFormError('Could not save the class. Please check the details and try again.');
    }
  }

  function cancelClass(session: ClassListItem) {
    const reason = window.prompt('Please enter the cancellation reason:');
    if (!reason?.trim()) return;

    updateClass.mutate({
      courseId: session.courseId,
      sessionId: session.id,
      payload: {
        status: 'cancelled',
        cancelReason: reason.trim(),
      },
    });
  }

  const saving = createClass.isPending || updateClass.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Classes"
        subtitle="Schedule classes, share joining details, and manage trainer attendance."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {allClasses.filter((item) => item.status === 'scheduled').length} upcoming/scheduled class(es)
        </p>
        <Button onClick={openCreateForm} disabled={courses.length === 0}>
          <Plus size={16} /> Schedule class
        </Button>
      </div>

      <Card>
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
          <CalendarCheck size={17} /> Today
        </h2>
        {todaysClasses.length === 0 ? (
          <p className="text-sm text-slate-500">No classes scheduled for today.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {todaysClasses.map((session) => (
              <div
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {session.title || `Day ${session.dayNumber}`} · {session.courseTitle}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <Clock3 size={13} />
                    {timeLabel(session.scheduledDate)}
                    {session.endsAt ? ` – ${timeLabel(session.endsAt)}` : ''}
                  </p>
                </div>
                {session.meetingLink && (
                  <a
                    href={session.meetingLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                  >
                    <Video size={14} /> Join class <ExternalLink size={12} />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {visibleClasses.length === 0 ? (
        <EmptyState
          icon={<Laptop size={26} />}
          title={showTodayOnly ? 'No classes scheduled today' : 'No classes scheduled'}
          description={showTodayOnly ? 'There are no scheduled or completed classes for today.' : 'Create a class for one of your courses. Enrolled students will receive a notification with its schedule and joining details.'}
        />
      ) : (
        <div className="space-y-3">
          {visibleClasses.map((session) => {
            const tone = STATUS_TONE[session.status];
            const isOnline = session.mode === 'live_online';

            return (
              <Card key={session.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-slate-900">
                        {session.title || `Day ${session.dayNumber}`}
                      </h2>
                      <Badge tone={tone}>{session.status}</Badge>
                      <Badge tone={isOnline ? 'purple' : 'blue'}>
                        {isOnline ? 'Online' : 'In-person'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-600">
                      {session.courseTitle}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                      <CalendarCheck size={13} />
                      {formatDate(session.scheduledDate)} · {timeLabel(session.scheduledDate)}
                      {session.endsAt ? ` – ${timeLabel(session.endsAt)}` : ''}
                    </p>
                    {session.description && (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                        {session.description}
                      </p>
                    )}
                    {session.meetingLink && (
                      <a
                        href={session.meetingLink}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                      >
                        <Video size={14} /> Join class <ExternalLink size={12} />
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {session.status !== 'cancelled' && (
                      <Link
                        to={`/trainer/courses/${session.courseId}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ClipboardCheck size={14} /> Attendance
                      </Link>
                    )}
                    {session.status === 'scheduled' && (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => openEditForm(session)}
                        >
                          <Pencil size={14} /> Edit
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => cancelClass(session)}
                          disabled={updateClass.isPending}
                        >
                          Cancel
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={formOpen} onClose={() => !saving && setFormOpen(false)} size="lg">
        <form onSubmit={handleSaveClass} noValidate className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {editing ? 'Edit class' : 'Schedule a class'}
          </h2>

          <div>
            <label className={LABEL_CLASS}>Course</label>
            <select
              className={SELECT_CLASS}
              value={form.courseId}
              onChange={(event) => changeCourse(event.target.value)}
              disabled={Boolean(editing)}
            >
              <option value="">Select course</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={LABEL_CLASS}>Class title</label>
            <Input
              value={form.title}
              onChange={(event) =>
                setForm((current) => ({ ...current, title: event.target.value }))
              }
              maxLength={160}
              placeholder="e.g. Introduction to Machine Learning"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLASS}>Start date & time</label>
              <Input
                type="datetime-local"
                value={form.scheduledDate}
                onChange={(event) =>
                  setForm((current) => ({ ...current, scheduledDate: event.target.value }))
                }
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>End date & time</label>
              <Input
                type="datetime-local"
                value={form.endsAt}
                min={form.scheduledDate || undefined}
                onChange={(event) =>
                  setForm((current) => ({ ...current, endsAt: event.target.value }))
                }
              />
            </div>
          </div>

          <div>
            <label className={LABEL_CLASS}>Class type</label>
            <select
              className={SELECT_CLASS}
              value={form.mode}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  mode: event.target.value as ClassMode,
                }))
              }
            >
              <option value="offline">In-person</option>
              <option value="live_online">Online / live class</option>
            </select>
          </div>

          <div>
            <label className={LABEL_CLASS}>
              Meeting / joining link {form.mode === 'live_online' ? '(required)' : '(optional)'}
            </label>
            <Input
              type="url"
              value={form.meetingLink}
              onChange={(event) =>
                setForm((current) => ({ ...current, meetingLink: event.target.value }))
              }
              placeholder="https://meet.google.com/..."
            />
          </div>

          <div>
            <label className={LABEL_CLASS}>Class description</label>
            <textarea
              rows={3}
              maxLength={2000}
              className={TEXTAREA_CLASS}
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({ ...current, description: event.target.value }))
              }
              placeholder="Topics, preparation, or instructions for students..."
            />
          </div>

          {formError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setFormOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Schedule class'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
