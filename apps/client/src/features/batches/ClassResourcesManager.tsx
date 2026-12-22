import { useState, type FormEvent } from 'react';
import {
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Plus,
  Presentation,
  StickyNote,
  Trash2,
  Upload,
  Video,
  ClipboardList,
} from 'lucide-react';
import type { ClassResourceDto, ClassResourceType, CohortDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, LABEL_CLASS, SELECT_CLASS, TEXTAREA_CLASS } from '../../components/ui/PageHeader';
import {
  MAX_UPLOAD_MB,
  useClassResources,
  useCreateClassResource,
  useDeleteClassResource,
  useUploadFile,
} from './api';
import { errorText } from './errorText';
import { formatDate } from './format';

export const RESOURCE_META: Record<ClassResourceType, { label: string; icon: typeof FileText }> = {
  pdf: { label: 'PDF', icon: FileText },
  assignment: { label: 'Assignment', icon: ClipboardList },
  slides: { label: 'Slides', icon: Presentation },
  notes: { label: 'Notes', icon: StickyNote },
  link: { label: 'Link', icon: Link2 },
  video: { label: 'Video', icon: Video },
};

export function ResourceRow({
  resource,
  onDelete,
  deleting,
}: {
  resource: ClassResourceDto;
  onDelete?: () => void;
  deleting?: boolean;
}) {
  const meta = RESOURCE_META[resource.type];
  const Icon = meta.icon;
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
        <Icon size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <a href={resource.url} target="_blank" rel="noreferrer" className="truncate text-sm font-medium text-slate-800 hover:text-blue-600 hover:underline">
            {resource.title}
          </a>
          <Badge tone="slate">{meta.label}</Badge>
          {resource.cohortName && <Badge tone="purple">{resource.cohortName}</Badge>}
        </div>
        {resource.description && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{resource.description}</p>}
        <p className="mt-0.5 text-[11px] text-slate-400">
          {resource.courseTitle}
          {resource.uploadedBy ? ` · ${resource.uploadedBy.name}` : ''} · {formatDate(resource.createdAt)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <a href={resource.url} target="_blank" rel="noreferrer" title="Open" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
          <ExternalLink size={15} />
        </a>
        {onDelete && (
          <button type="button" title="Remove" disabled={deleting} onClick={onDelete} className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40">
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

interface ClassResourcesManagerProps {
  courses: { id: string; title: string }[];
  batches: CohortDto[];
}

/** Trainer / course admin: share PDFs, assignments and links with students. */
export function ClassResourcesManager({ courses, batches }: ClassResourcesManagerProps) {
  const [courseFilter, setCourseFilter] = useState('');
  const { data: resources = [], isLoading } = useClassResources({ courseId: courseFilter || undefined });
  const deleteResource = useDeleteClassResource();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><FolderOpen size={17} /> Shared class content</h2>
          <p className="text-xs text-slate-500">Assignment PDFs, slides, notes and links your students can open.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select className={`${SELECT_CLASS} w-auto`} value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)}>
            <option value="">All courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <Button onClick={() => setOpen(true)} disabled={courses.length === 0}><Plus size={16} /> Share content</Button>
        </div>
      </div>
      {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : resources.length === 0 ? (
        <EmptyState
          icon={<FolderOpen size={26} />}
          title="Nothing shared yet"
          description={courses.length === 0 ? 'You will be able to share content once a course or batch is assigned to you.' : 'Share an assignment PDF or a Drive/GitHub link with a course or a single batch.'}
        />
      ) : (
        <div className="divide-y divide-slate-100">
          {resources.map((r) => (
            <ResourceRow
              key={r.id}
              resource={r}
              deleting={deleteResource.isPending}
              onDelete={() => {
                if (!window.confirm(`Remove "${r.title}"? Students will no longer see it.`)) return;
                setError('');
                deleteResource.mutate(r.id, { onError: (err) => setError(errorText(err, "Couldn't remove it.")) });
              }}
            />
          ))}
        </div>
      )}

      <ShareResourceModal open={open} onClose={() => setOpen(false)} courses={courses} batches={batches} defaultCourseId={courseFilter} />
    </Card>
  );
}

function ShareResourceModal({
  open,
  onClose,
  courses,
  batches,
  defaultCourseId,
}: {
  open: boolean;
  onClose: () => void;
  courses: { id: string; title: string }[];
  batches: CohortDto[];
  defaultCourseId: string;
}) {
  const createResource = useCreateClassResource();
  const upload = useUploadFile();
  const [courseId, setCourseId] = useState('');
  const [cohortId, setCohortId] = useState('');
  const [type, setType] = useState<ClassResourceType>('assignment');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState<'file' | 'link'>('file');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [wasOpen, setWasOpen] = useState(false);

  if (open && !wasOpen) {
    setWasOpen(true);
    setCourseId(defaultCourseId || (courses.length === 1 ? (courses[0]?.id ?? '') : ''));
    setCohortId('');
    setType('assignment');
    setTitle('');
    setDescription('');
    setSource('file');
    setUrl('');
    setFile(null);
    setError('');
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  const courseBatches = batches.filter((b) => b.course?.id === courseId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!courseId) return setError('Select a course.');
    if (title.trim().length < 2) return setError('Enter a title.');
    let finalUrl = url.trim();
    try {
      if (source === 'file') {
        if (!file) return setError('Choose a file to upload.');
        const uploaded = await upload.mutateAsync({ file, folder: 'class-resources' });
        finalUrl = uploaded.url;
      } else if (!/^https?:\/\//i.test(finalUrl)) {
        return setError('Enter a full link starting with https://');
      }
      await createResource.mutateAsync({
        courseId,
        cohortId: cohortId || null,
        title: title.trim(),
        description: description.trim() || undefined,
        type: source === 'link' && type === 'pdf' ? 'link' : type,
        url: finalUrl,
      });
      onClose();
    } catch (err) {
      setError(errorText(err, "Couldn't share it. Please try again."));
    }
  }

  const busy = upload.isPending || createResource.isPending;

  return (
    <Modal open={open} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <h2 className="text-lg font-semibold text-slate-900">Share class content</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASS}>Course</label>
            <select className={SELECT_CLASS} value={courseId} onChange={(e) => { setCourseId(e.target.value); setCohortId(''); }}>
              <option value="">Select course</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>Share with</label>
            <select className={SELECT_CLASS} value={cohortId} onChange={(e) => setCohortId(e.target.value)} disabled={!courseId}>
              <option value="">All students of the course</option>
              {courseBatches.map((b) => <option key={b.id} value={b.id}>Batch: {b.name}</option>)}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASS}>Type</label>
            <select className={SELECT_CLASS} value={type} onChange={(e) => setType(e.target.value as ClassResourceType)}>
              {Object.entries(RESOURCE_META).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>Title</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Week 1 assignment" maxLength={160} />
          </div>
        </div>
        <div>
          <label className={LABEL_CLASS}>Description (optional)</label>
          <textarea rows={2} className={TEXTAREA_CLASS} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </div>

        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium">
          {(['file', 'link'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSource(s)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 ${source === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              {s === 'file' ? <><Upload size={13} /> Upload file</> : <><Link2 size={13} /> Paste link</>}
            </button>
          ))}
        </div>
        {source === 'file' ? (
          <div>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.md,.zip,.png,.jpg,.jpeg,.ipynb"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
            <p className="mt-1 text-[11px] text-slate-500">PDF, Office documents, images or zip — up to {MAX_UPLOAD_MB} MB.</p>
          </div>
        ) : (
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/… or https://github.com/…" />
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{upload.isPending ? 'Uploading…' : createResource.isPending ? 'Sharing…' : 'Share'}</Button>
        </div>
      </form>
    </Modal>
  );
}
