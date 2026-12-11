import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Eye,
  GraduationCap,
  ListOrdered,
  Plus,
  Trash2,
  UserRound,
  Wallet,
} from 'lucide-react';
import {
  SUPPORTED_PAID_COURSE_CURRENCIES,
  type CourseDeliveryMode,
  type CourseStatus,
  type SyllabusDayDto,
} from '@forge-loom/shared-types';
import {
  useAssignableTrainers,
  useCourse,
  useCreateCourse,
  useUpdateCourse,
  useDeleteCourse,
  useUpdateCourseStatus,
} from '../../features/course-admin/hooks';
import { useCourseSessions } from '../../features/trainer/hooks';
import {
  errorCount,
  LIMITS,
  lockedDayIds,
  newEditorDay,
  publishReadiness,
  renumber,
  syllabusEditProblem,
  toEditorDays,
  toSyllabusInput,
  validateCourseForm,
  type EditorDay,
} from '../../features/course-admin/courseForm';
import { EditorSection, FormField } from '../../features/course-admin/FormField';
import { CONTROL_CLASS, controlTone, describedBy } from '../../features/course-admin/formStyles';
import { PublishChecklist } from '../../features/course-admin/PublishChecklist';
import { SyllabusEditor } from '../../features/course-admin/SyllabusEditor';
import { Modal } from '../../components/ui/Modal';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PageLoading } from '../../components/ui/PageLoading';
import { ApiClientError } from '../../lib/apiClient';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { useUnsavedChangesGuard } from '../../lib/useUnsavedChangesGuard';
import { useStudioPaths } from '../../features/course-admin/studioPaths';

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  deliveryMode: 'Delivery mode',
  durationHours: 'Duration (hours)',
  durationDays: 'Duration (days)',
  price: 'Price',
  currency: 'Currency',
  syllabus: 'Syllabus',
  trainerEmail: 'Trainer',
};

// Sentinel for "the current trainer isn't in the active list (e.g. suspended)
// — leave the assignment as it is".
const KEEP_CURRENT_TRAINER = '__keep__';

const STATUS_INFO: Record<
  CourseStatus,
  { tone: 'slate' | 'green' | 'blue'; label: string; description: string }
> = {
  draft: {
    tone: 'slate',
    label: 'Draft',
    description: 'Only you can see this course. Publish it to list it in the student catalog.',
  },
  published: {
    tone: 'green',
    label: 'Published',
    description:
      'Listed in the catalog and open for enrollment. Archive it to stop new enrollments — enrolled students keep access.',
  },
  archived: {
    tone: 'blue',
    label: 'Archived',
    description:
      "Read-only. Enrolled students and the trainer can still open it, but it's no longer in the catalog.",
  },
};

interface FormSnapshot {
  title: string;
  description: string;
  deliveryMode: CourseDeliveryMode;
  durationHours: string;
  durationDays: string;
  price: string;
  currency: string;
  syllabus: SyllabusDayDto[];
  trainerEmail: string;
}

// Comparable form of the editor state, used to detect unsaved changes. Blank
// optional fields are normalized so "never typed" and "typed then cleared"
// compare equal.
function snapshotKey(form: FormSnapshot): string {
  return JSON.stringify({
    ...form,
    syllabus: form.syllabus.map((day) => [
      day.id ?? null,
      day.title,
      day.description ?? '',
      day.youtubeVideoId ?? '',
    ]),
  });
}

type TouchedField = 'title' | 'durationHours' | 'durationDays';

export function CourseEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const navigate = useNavigate();
  const studio = useStudioPaths();

  const { data: existing, isLoading, error: loadError } = useCourse(id);
  const {
    data: trainers,
    isLoading: trainersLoading,
    error: trainersError,
  } = useAssignableTrainers();
  // Held/cancelled sessions pin their syllabus day (offline courses only).
  const { data: sessions } = useCourseSessions(
    existing?.deliveryMode === 'offline' ? existing.id : undefined
  );
  const createCourse = useCreateCourse();
  const updateCourse = useUpdateCourse(id ?? '');
  const updateStatus = useUpdateCourseStatus(id ?? '');
  const deleteCourse = useDeleteCourse(id ?? '');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<number | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<CourseDeliveryMode>('online');
  const [durationHours, setDurationHours] = useState('0');
  const [durationDays, setDurationDays] = useState('0');
  const [price, setPrice] = useState('0');
  const [currency, setCurrency] = useState('INR');
  const [syllabus, setSyllabus] = useState<EditorDay[]>([]);
  // '' = no trainer; otherwise a trainer email or KEEP_CURRENT_TRAINER.
  const [trainerEmail, setTrainerEmail] = useState('');
  const [initialTrainerEmail, setInitialTrainerEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [touched, setTouched] = useState<Set<TouchedField>>(new Set());
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [syllabusNotice, setSyllabusNotice] = useState<string | null>(null);
  const [focusDayKey, setFocusDayKey] = useState<string | null>(null);
  // Synchronous guard: state updates land a render late, so a fast double
  // click could otherwise send two save/publish requests.
  const busyRef = useRef(false);

  useEffect(() => {
    if (!existing) return;
    setTitle(existing.title);
    setDescription(existing.description ?? '');
    setDeliveryMode(existing.deliveryMode);
    setDurationHours(String(existing.durationHours));
    setDurationDays(String(existing.durationDays));
    setPrice(String(existing.price));
    setCurrency(existing.currency);
    setSyllabus(toEditorDays(existing.syllabus));
  }, [existing]);

  // Pre-select the currently assigned trainer once both the course and the
  // trainer list are available.
  useEffect(() => {
    if (!existing || !trainers) return;
    const current = existing.trainerId
      ? (trainers.find((t) => t.id === existing.trainerId)?.email ?? KEEP_CURRENT_TRAINER)
      : '';
    setTrainerEmail(current);
    setInitialTrainerEmail(current);
  }, [existing, trainers]);

  const savedKey = useMemo(
    () =>
      snapshotKey(
        existing
          ? {
              title: existing.title,
              description: existing.description ?? '',
              deliveryMode: existing.deliveryMode,
              durationHours: String(existing.durationHours),
              durationDays: String(existing.durationDays),
              price: String(existing.price),
              currency: existing.currency,
              syllabus: existing.syllabus,
              trainerEmail: initialTrainerEmail,
            }
          : {
              title: '',
              description: '',
              deliveryMode: 'online',
              durationHours: '0',
              durationDays: '0',
              price: '0',
              currency: 'INR',
              syllabus: [],
              trainerEmail: '',
            }
      ),
    [existing, initialTrainerEmail]
  );
  const syllabusForApi = toSyllabusInput(syllabus, deliveryMode);
  const currentKey = snapshotKey({
    title,
    description,
    deliveryMode,
    durationHours,
    durationDays,
    price,
    currency,
    syllabus: syllabusForApi,
    trainerEmail,
  });
  const isArchived = existing?.status === 'archived';
  const isDirty = !isArchived && currentKey !== savedKey;

  const formValues = {
    title,
    description,
    deliveryMode,
    durationHours,
    durationDays,
    price,
    currency,
    syllabus,
  };
  const errors = validateCourseForm(formValues);
  const hasTrainer = trainerEmail !== '';
  const readiness = publishReadiness(formValues, existing?.status, hasTrainer);
  const locked = useMemo(
    () => lockedDayIds(existing?.syllabus ?? [], sessions ?? []),
    [existing, sessions]
  );

  useUnsavedChangesGuard(isDirty);

  if (isEditing && isLoading) {
    return <PageLoading />;
  }

  if (isEditing && loadError) {
    const forbidden = loadError instanceof ApiClientError && loadError.status === 403;
    const notFound = loadError instanceof ApiClientError && loadError.status === 404;
    return (
      <div className="mx-auto max-w-3xl">
        <Card className="py-10 text-center">
          <h1 className="text-lg font-semibold text-slate-900">
            {forbidden
              ? "You can't edit this course"
              : notFound
                ? 'Course not found'
                : "Couldn't load this course"}
          </h1>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {forbidden
              ? 'It belongs to another course admin. Only the admin who created a course can edit it.'
              : notFound
                ? 'It may have been deleted, or the link is wrong.'
                : apiErrorMessage(loadError, 'Something went wrong. Please try again.')}
          </p>
          <Link
            to={studio.list}
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Back to My Courses
          </Link>
        </Card>
      </div>
    );
  }

  /** Field errors appear once a field was left, or after a save attempt. */
  function shown(field: TouchedField): string | undefined {
    return showAllErrors || touched.has(field) ? errors[field] : undefined;
  }

  function touch(field: TouchedField) {
    setTouched((prev) => (prev.has(field) ? prev : new Set(prev).add(field)));
  }

  /** Applies a syllabus edit unless the server would refuse it on save. */
  function changeSyllabus(next: EditorDay[]): boolean {
    const problem = syllabusEditProblem(existing?.syllabus ?? [], next, locked);
    if (problem) {
      setSyllabusNotice(problem);
      return false;
    }
    setSyllabusNotice(null);
    setSyllabus(next);
    return true;
  }

  function addDay() {
    const day = newEditorDay(syllabus.length + 1, deliveryMode);
    if (changeSyllabus(renumber([...syllabus, day]))) setFocusDayKey(day.key);
  }

  function requestRemoveDay(index: number) {
    const day = syllabus[index];
    if (!day) return;
    // Removing a saved lesson from a live course deletes students' progress
    // on it when saved — ask first. Unsaved or draft lessons go straight away.
    if (day.id && existing?.status === 'published') {
      const blocked = syllabusEditProblem(
        existing.syllabus,
        renumber(syllabus.filter((_, i) => i !== index)),
        locked
      );
      if (blocked) {
        setSyllabusNotice(blocked);
        return;
      }
      setPendingRemoval(index);
      return;
    }
    removeDay(index);
  }

  function removeDay(index: number) {
    changeSyllabus(renumber(syllabus.filter((_, i) => i !== index)));
  }

  function moveDay(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= syllabus.length) return;
    const next = [...syllabus];
    const day = next[index];
    const swapWith = next[target];
    if (!day || !swapWith) return;
    next[index] = swapWith;
    next[target] = day;
    changeSyllabus(renumber(next));
  }

  function updateDay(index: number, patch: Partial<EditorDay>) {
    setSyllabus((prev) => prev.map((day, i) => (i === index ? { ...day, ...patch } : day)));
  }

  /** Returns true if the course was saved. */
  async function saveCourse(): Promise<boolean> {
    setError(null);
    setSaved(false);

    if (errorCount(errors) > 0) {
      setShowAllErrors(true);
      const count = errorCount(errors);
      setError(
        `Fix the ${count} highlighted ${count === 1 ? 'problem' : 'problems'} before saving.`
      );
      return false;
    }

    const fields = {
      title: title.trim(),
      description: description.trim() ? description : undefined,
      deliveryMode,
      durationHours: Number(durationHours),
      durationDays: Number(durationDays),
      price: Number(price),
      currency: currency.trim().toUpperCase(),
      // Store just the video id even if a full URL was pasted.
      syllabus: syllabusForApi,
    };

    try {
      if (isEditing) {
        const trainerChanged =
          trainerEmail !== initialTrainerEmail && trainerEmail !== KEEP_CURRENT_TRAINER;
        await updateCourse.mutateAsync({
          ...fields,
          ...(trainerChanged && { trainerEmail: trainerEmail || null }),
        });
        setSaved(true);
        setShowAllErrors(false);
        setTouched(new Set());
      } else {
        const course = await createCourse.mutateAsync({
          ...fields,
          trainerEmail: trainerEmail || undefined,
        });
        navigate(studio.edit(course.id), { replace: true });
      }
      return true;
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save the course. Please try again.', FIELD_LABELS));
      return false;
    }
  }

  /** One save/publish/archive at a time, even on a fast double click. */
  async function exclusive(task: () => Promise<unknown>) {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await task();
    } finally {
      busyRef.current = false;
    }
  }

  function handleSave() {
    void exclusive(saveCourse);
  }

  // Publishing what's on screen: unsaved edits are saved first, and nothing is
  // published if that save fails.
  function handlePublish() {
    void exclusive(async () => {
      if (isDirty && !(await saveCourse())) return;
      setError(null);
      setSaved(false);
      try {
        await updateStatus.mutateAsync('published');
      } catch (err) {
        setError(apiErrorMessage(err, 'Could not publish this course.'));
      }
    });
  }

  // Archiving freezes the course, so unsaved edits would be lost for good.
  function handleArchive() {
    void exclusive(async () => {
      if (isDirty && !(await saveCourse())) {
        setConfirmingArchive(false);
        return;
      }
      setError(null);
      setSaved(false);
      try {
        await updateStatus.mutateAsync('archived');
      } catch (err) {
        setError(apiErrorMessage(err, 'Could not archive this course.'));
      } finally {
        setConfirmingArchive(false);
      }
    });
  }

  async function handleDelete() {
    setDeleteError(null);
    try {
      await deleteCourse.mutateAsync();
      navigate(studio.list, { replace: true });
    } catch (err) {
      setDeleteError(apiErrorMessage(err, 'Could not delete this course.'));
    }
  }

  const isSaving = createCourse.isPending || updateCourse.isPending;
  const isBusy = isSaving || updateStatus.isPending;
  const canDelete = existing?.status === 'draft' || existing?.status === 'archived';
  const status = existing ? STATUS_INFO[existing.status] : null;
  const showChecklist = !existing || existing.status === 'draft';
  const priceError = errors.price;
  const isFree = Number(price) === 0 && price.trim() !== '';
  const normalizedCurrency = currency.trim().toUpperCase();
  const legacyCurrency =
    normalizedCurrency !== '' && !SUPPORTED_PAID_COURSE_CURRENCIES.includes(normalizedCurrency);
  const removalDay = pendingRemoval !== null ? syllabus[pendingRemoval] : undefined;

  const saveStateMessage = error ? null : isSaving ? (
    <p className="text-sm text-slate-500" role="status">
      Saving…
    </p>
  ) : saved && !isDirty ? (
    <p className="text-sm text-green-600" role="status">
      All changes saved.
    </p>
  ) : isDirty ? (
    <p className="text-sm text-amber-600" role="status">
      You have unsaved changes.
    </p>
  ) : null;

  return (
    <div className="mx-auto max-w-6xl pb-24 lg:pb-0">
      <Link
        to={studio.list}
        className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600"
      >
        <ArrowLeft size={13} aria-hidden /> My Courses
      </Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold text-slate-900 sm:text-2xl">
              {isEditing ? existing?.title || 'Edit course' : 'New course'}
            </h1>
            {status && <Badge tone={status.tone}>{status.label}</Badge>}
          </div>
          <p className="text-sm text-slate-500">
            {isEditing
              ? 'Edit the course details and its day-by-day syllabus.'
              : 'Set the course details and build its day-by-day syllabus.'}
          </p>
        </div>
        {existing && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={studio.preview(existing.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Eye size={14} aria-hidden /> Student preview
            </Link>
            <Link
              to={studio.students(existing.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <GraduationCap size={14} aria-hidden /> Students &amp; certificates
            </Link>
          </div>
        )}
      </div>

      {isArchived && (
        <div className="mb-6 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          This course is archived, so it&apos;s read-only. Enrolled students and the trainer can
          still open it, but it&apos;s no longer in the catalog.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <fieldset disabled={isArchived} className="flex min-w-0 flex-col gap-6">
          <legend className="sr-only">Course details</legend>

          <EditorSection
            id="info"
            title="Course information"
            description="What students see first in the catalog."
            icon={<BookOpen size={18} aria-hidden />}
          >
            <div className="flex flex-col gap-4">
              <FormField
                id="course-title"
                label="Title"
                required
                error={shown('title')}
                trailing={
                  <span
                    className={`text-xs ${title.trim().length > LIMITS.titleMax ? 'text-red-600' : 'text-slate-400'}`}
                  >
                    {title.trim().length}/{LIMITS.titleMax}
                  </span>
                }
              >
                <Input
                  id="course-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={() => touch('title')}
                  placeholder="e.g. Full Stack Web Development"
                  aria-invalid={Boolean(shown('title'))}
                  aria-describedby={describedBy('course-title')}
                  className={shown('title') ? controlTone(true) : ''}
                />
              </FormField>
              <FormField
                id="course-description"
                label="Description"
                hint="Optional, but shown in the catalog and on the course page. Line breaks are kept."
              >
                <textarea
                  id="course-description"
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What will students learn? Who is it for?"
                  aria-describedby={describedBy('course-description')}
                  className={`${CONTROL_CLASS} ${controlTone(false)} resize-y`}
                />
              </FormField>
            </div>
          </EditorSection>

          <EditorSection
            id="delivery"
            title="Delivery and pricing"
            description="How the course runs and what it costs."
            icon={<Wallet size={18} aria-hidden />}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="delivery-mode"
                label="Delivery mode"
                className="sm:col-span-2"
                hint={
                  deliveryMode === 'online'
                    ? 'Self-paced: video and reading lessons in the course player.'
                    : 'In person: a session per syllabus day, with attendance taken by the trainer.'
                }
              >
                <select
                  id="delivery-mode"
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value as CourseDeliveryMode)}
                  aria-describedby={describedBy('delivery-mode')}
                  className={`${CONTROL_CLASS} ${controlTone(false)}`}
                >
                  <option value="online">Online</option>
                  <option value="offline">In person (offline)</option>
                </select>
              </FormField>
              <FormField
                id="duration-hours"
                label="Duration (hours)"
                required
                error={shown('durationHours')}
                hint="Total learning time, in whole hours."
              >
                <Input
                  id="duration-hours"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={LIMITS.durationHoursMax}
                  step={1}
                  value={durationHours}
                  onChange={(e) => setDurationHours(e.target.value)}
                  onBlur={() => touch('durationHours')}
                  aria-invalid={Boolean(shown('durationHours'))}
                  aria-describedby={describedBy('duration-hours')}
                  className={shown('durationHours') ? controlTone(true) : ''}
                />
              </FormField>
              <FormField
                id="duration-days"
                label="Duration (days)"
                required
                error={shown('durationDays')}
                hint="How many days the course runs."
              >
                <Input
                  id="duration-days"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={LIMITS.durationDaysMax}
                  step={1}
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  onBlur={() => touch('durationDays')}
                  aria-invalid={Boolean(shown('durationDays'))}
                  aria-describedby={describedBy('duration-days')}
                  className={shown('durationDays') ? controlTone(true) : ''}
                />
              </FormField>
              <FormField
                id="course-price"
                label="Price"
                required
                // Price problems show as you type — same rule the server enforces.
                error={priceError}
                hint={
                  isFree
                    ? 'Free course — students enroll without paying.'
                    : 'Paid course — students pay once through Razorpay. Use 0 for free.'
                }
              >
                <Input
                  id="course-price"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={LIMITS.priceMax}
                  step={0.01}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  aria-invalid={Boolean(priceError)}
                  aria-describedby={describedBy('course-price')}
                  className={priceError ? controlTone(true) : ''}
                />
              </FormField>
              <FormField
                id="course-currency"
                label="Currency"
                hint={
                  legacyCurrency
                    ? `${normalizedCurrency} can only be used for a free course. Switch to INR to charge for it.`
                    : 'Paid courses are charged in INR.'
                }
              >
                <select
                  id="course-currency"
                  value={normalizedCurrency || 'INR'}
                  onChange={(e) => setCurrency(e.target.value)}
                  aria-describedby={describedBy('course-currency')}
                  className={`${CONTROL_CLASS} ${controlTone(false)}`}
                >
                  {SUPPORTED_PAID_COURSE_CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                  {legacyCurrency && (
                    <option value={normalizedCurrency}>
                      {normalizedCurrency} (free courses only)
                    </option>
                  )}
                </select>
              </FormField>
            </div>
          </EditorSection>

          <EditorSection
            id="trainer"
            title="Trainer assignment"
            description="Optional. The assigned trainer teaches the course and can issue certificates."
            icon={<UserRound size={18} aria-hidden />}
          >
            <FormField
              id="trainer-select"
              label="Assigned trainer"
              error={
                trainersError
                  ? apiErrorMessage(trainersError, "Couldn't load the trainer list.")
                  : undefined
              }
              hint={
                trainers && trainers.length === 0
                  ? 'No active trainers are available to assign yet.'
                  : deliveryMode === 'offline'
                    ? 'In-person sessions are assigned to this trainer, who takes attendance.'
                    : 'Students see whether a trainer is assigned, never their email.'
              }
            >
              <select
                id="trainer-select"
                value={trainerEmail}
                onChange={(e) => setTrainerEmail(e.target.value)}
                disabled={trainersLoading || Boolean(trainersError)}
                aria-describedby={describedBy('trainer-select')}
                className={`${CONTROL_CLASS} ${controlTone(false)}`}
              >
                <option value="">
                  {trainersLoading ? 'Loading trainers…' : 'No trainer assigned'}
                </option>
                {trainerEmail === KEEP_CURRENT_TRAINER && (
                  <option value={KEEP_CURRENT_TRAINER}>Current trainer (no longer active)</option>
                )}
                {trainers?.map((trainer) => (
                  <option key={trainer.id} value={trainer.email}>
                    {trainer.email}
                    {trainer.collegeName ? ` — ${trainer.collegeName}` : ''}
                  </option>
                ))}
              </select>
            </FormField>
          </EditorSection>

          <EditorSection
            id="syllabus"
            title="Syllabus and lessons"
            description={
              deliveryMode === 'online'
                ? 'One lesson per day: a video, or reading that students mark as read.'
                : 'One session per day.'
            }
            icon={<ListOrdered size={18} aria-hidden />}
            actions={
              !isArchived && syllabus.length > 0 ? (
                <Button variant="secondary" onClick={addDay}>
                  <Plus size={14} aria-hidden /> Add lesson
                </Button>
              ) : undefined
            }
          >
            <SyllabusEditor
              days={syllabus}
              deliveryMode={deliveryMode}
              readOnly={isArchived}
              errors={showAllErrors ? errors.days : visibleVideoErrors(errors.days)}
              lockedIds={locked}
              notice={syllabusNotice}
              onAdd={addDay}
              onMove={moveDay}
              onRemove={requestRemoveDay}
              onUpdate={updateDay}
              focusKey={focusDayKey}
              onFocused={() => setFocusDayKey(null)}
            />
          </EditorSection>
        </fieldset>

        <aside
          className="flex flex-col gap-6 lg:sticky lg:top-6 lg:self-start"
          aria-label="Publishing and management"
        >
          <section
            aria-labelledby="manage-heading"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 id="manage-heading" className="font-semibold text-slate-900">
              {existing ? 'Status' : 'Create course'}
            </h2>
            <p className="mb-4 text-sm text-slate-500">
              {status
                ? status.description
                : 'Save to create the course as a draft. You can publish it afterwards.'}
            </p>

            {error && (
              <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
            <div className="mb-3">{saveStateMessage}</div>

            {!isArchived && (
              <div className="flex flex-col gap-2">
                <Button onClick={handleSave} disabled={isBusy || (isEditing && !isDirty)}>
                  {isSaving ? 'Saving…' : isEditing ? 'Save changes' : 'Create draft'}
                </Button>
                {isEditing && existing?.status === 'draft' && (
                  <Button
                    variant="secondary"
                    onClick={handlePublish}
                    disabled={isBusy || !readiness.ready}
                    aria-describedby="publish-checklist-heading"
                  >
                    {updateStatus.isPending
                      ? 'Publishing…'
                      : isDirty
                        ? 'Save & publish'
                        : 'Publish'}
                  </Button>
                )}
                {isEditing && existing?.status === 'published' && (
                  <Button
                    variant="secondary"
                    onClick={() => setConfirmingArchive(true)}
                    disabled={isBusy}
                  >
                    {isDirty ? 'Save & archive…' : 'Archive…'}
                  </Button>
                )}
              </div>
            )}
          </section>

          {showChecklist && <PublishChecklist readiness={readiness} />}

          {isEditing && canDelete && (
            <section
              aria-labelledby="delete-heading"
              className="rounded-2xl border border-red-100 bg-white p-5"
            >
              <h2 id="delete-heading" className="text-sm font-semibold text-slate-900">
                Delete this course
              </h2>
              <p className="mb-3 text-xs text-slate-500">
                Only possible if no student has ever enrolled. This can&apos;t be undone.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmingDelete(true);
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
              >
                <Trash2 size={14} aria-hidden /> Delete course
              </button>
            </section>
          )}
        </aside>
      </div>

      {/* Phones: keep Save within reach at the bottom of a long form. */}
      {!isArchived && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <span className="min-w-0 truncate text-xs text-slate-500">
            {isSaving
              ? 'Saving…'
              : isDirty
                ? 'Unsaved changes'
                : isEditing
                  ? 'All changes saved'
                  : 'New course'}
          </span>
          <Button onClick={handleSave} disabled={isBusy || (isEditing && !isDirty)}>
            {isSaving ? 'Saving…' : isEditing ? 'Save' : 'Create draft'}
          </Button>
        </div>
      )}

      <Modal open={removalDay !== undefined} onClose={() => setPendingRemoval(null)}>
        <h2 className="text-lg font-semibold text-slate-900">
          Remove Day {removalDay?.dayNumber}
          {removalDay?.title ? ` — “${removalDay.title}”` : ''}?
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          This course is published, so students may have progress on this lesson. When you save, the
          lesson and that progress are deleted, and later lessons move up a day.
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setPendingRemoval(null)}>
            Keep lesson
          </Button>
          <button
            type="button"
            onClick={() => {
              if (pendingRemoval !== null) removeDay(pendingRemoval);
              setPendingRemoval(null);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            <Trash2 size={14} aria-hidden /> Remove lesson
          </button>
        </div>
      </Modal>

      <Modal open={confirmingArchive} onClose={() => !isBusy && setConfirmingArchive(false)}>
        <h2 className="text-lg font-semibold text-slate-900">Archive “{existing?.title}”?</h2>
        <p className="mt-1 text-sm text-slate-500">
          It leaves the catalog and becomes read-only. Enrolled students and the trainer keep
          access. Archiving can&apos;t be undone.
          {isDirty ? ' Your unsaved changes are saved first.' : ''}
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setConfirmingArchive(false)} disabled={isBusy}>
            Cancel
          </Button>
          <Button onClick={handleArchive} disabled={isBusy}>
            {isBusy ? 'Archiving…' : 'Archive course'}
          </Button>
        </div>
      </Modal>

      <Modal
        open={confirmingDelete}
        onClose={() => !deleteCourse.isPending && setConfirmingDelete(false)}
      >
        <h2 className="text-lg font-semibold text-slate-900">Delete “{existing?.title}”?</h2>
        <p className="mt-1 text-sm text-slate-500">
          The course and its syllabus will be permanently removed. This can&apos;t be undone.
        </p>
        {deleteError && <p className="mt-3 text-sm text-red-600">{deleteError}</p>}
        <div className="mt-5 flex justify-end gap-3">
          <Button
            variant="secondary"
            onClick={() => setConfirmingDelete(false)}
            disabled={deleteCourse.isPending}
          >
            {deleteError ? 'Close' : 'Cancel'}
          </Button>
          {!deleteError && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={deleteCourse.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:bg-red-300"
            >
              {deleteCourse.isPending ? 'Deleting…' : 'Delete permanently'}
            </button>
          )}
        </div>
      </Modal>
    </div>
  );
}

/**
 * Before the first save attempt, only video-link errors show (as you type —
 * an unparseable link is worth flagging immediately); "needs a title" waits
 * so a just-added lesson isn't shown as an error.
 */
function visibleVideoErrors(
  days: Record<number, { title?: string; video?: string }>
): Record<number, { video?: string }> {
  const visible: Record<number, { video?: string }> = {};
  for (const [index, dayErrors] of Object.entries(days)) {
    if (dayErrors.video) visible[Number(index)] = { video: dayErrors.video };
  }
  return visible;
}
