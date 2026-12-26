import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, BellRing, FileDown, Megaphone, Paperclip, Plus, ShieldAlert } from 'lucide-react';
import type { NoticeCategory, NoticeDto, NoticePriority } from '@forge-loom/shared-types';
import { useAuth } from '../../auth/AuthContext';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { apiRequest } from '../../lib/apiClient';
import { useMyNotices, useNotice, useNoticeColleges, usePublishNotice } from '../../features/notices/api';

const CATEGORIES: { value: NoticeCategory; label: string }[] = [
  { value: 'general_announcement', label: 'General Announcement' },
  { value: 'academic_update', label: 'Academic Update' },
  { value: 'important_information', label: 'Important Information' },
  { value: 'examination', label: 'Examination' },
  { value: 'event', label: 'Event' },
  { value: 'holiday', label: 'Holiday' },
  { value: 'emergency_notice', label: 'Emergency Notice' },
];

const PRIORITIES: { value: NoticePriority; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'important', label: 'Important' },
  { value: 'urgent', label: 'Urgent' },
];

function basePath(role: string | undefined): string {
  if (role === 'student') return '/student/notices';
  if (role === 'college_admin') return '/college/notices';
  if (role === 'forge_admin') return '/admin/notices';
  return '/trainer/notices';
}

function categoryLabel(category: NoticeCategory): string {
  return CATEGORIES.find((item) => item.value === category)?.label ?? category;
}

function priorityTone(priority: NoticePriority): 'slate' | 'amber' | 'red' {
  if (priority === 'urgent') return 'red';
  if (priority === 'important') return 'amber';
  return 'slate';
}

function NoticeCard({ notice, href }: { notice: NoticeDto; href: string }) {
  return (
    <Link to={href} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
      <Card className="transition hover:border-blue-200 hover:shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">{notice.title}</h2>
            <p className="mt-1 text-sm text-slate-600">{notice.collegeName} · {categoryLabel(notice.category)}</p>
          </div>
          <Badge tone={priorityTone(notice.priority)}>{notice.priority}</Badge>
        </div>
        <p className="mt-3 line-clamp-3 whitespace-pre-wrap text-sm text-slate-600">{notice.description}</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>{notice.publisher.name} · {new Date(notice.publishedAt).toLocaleString()}</span>
          {notice.attachments.length > 0 && <span className="inline-flex items-center gap-1"><Paperclip size={13} /> {notice.attachments.length} attachment(s)</span>}
        </div>
      </Card>
    </Link>
  );
}

export function NoticesPage() {
  const { user } = useAuth();
  const trainer = user?.role === 'trainer';
  const { data: notices = [], isLoading, isError, refetch } = useMyNotices();
  const { data: colleges = [], isLoading: collegesLoading, error: collegesError } = useNoticeColleges(trainer);
  const publishNotice = usePublishNotice();
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [category, setCategory] = useState<NoticeCategory>('general_announcement');
  const [priority, setPriority] = useState<NoticePriority>('normal');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => globalThis.crypto.randomUUID());

  useEffect(() => {
    if (!collegeId && colleges.length === 1) setCollegeId(colleges[0]!.id);
  }, [collegeId, colleges]);

  if (isLoading || (trainer && collegesLoading)) return <PageLoading />;
  const routeBase = basePath(user?.role);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!collegeId) return;
    publishNotice.mutate({ title, description, collegeId, category, priority, attachments, idempotencyKey }, {
      onSuccess: () => {
        setTitle('');
        setDescription('');
        setCategory('general_announcement');
        setPriority('normal');
        setAttachments([]);
        if (fileInput.current) fileInput.current.value = '';
        setIdempotencyKey(globalThis.crypto.randomUUID());
      },
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Notices & Announcements" subtitle={trainer ? 'Publish college notices and review notices you have shared.' : 'College notices and announcements for your community.'} />

      {trainer && (
        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900"><Plus size={17} /> Publish a notice</h2>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="notice-title" className="mb-1 block text-sm font-medium text-slate-700">Notice title</label>
                <Input id="notice-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required />
              </div>
              <div>
                <label htmlFor="notice-college" className="mb-1 block text-sm font-medium text-slate-700">College</label>
                <select id="notice-college" value={collegeId} onChange={(event) => setCollegeId(event.target.value)} required className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                  <option value="">Select college</option>
                  {colleges.map((college) => <option key={college.id} value={college.id}>{college.name}</option>)}
                </select>
                {collegesError && <p className="mt-1 text-xs text-red-600">Could not load your authorized college.</p>}
                {!collegesLoading && colleges.length === 0 && <p className="mt-1 text-xs text-amber-700">Your account is not assigned to a college.</p>}
              </div>
              <div>
                <label htmlFor="notice-category" className="mb-1 block text-sm font-medium text-slate-700">Category</label>
                <select id="notice-category" value={category} onChange={(event) => setCategory(event.target.value as NoticeCategory)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                  {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="notice-priority" className="mb-1 block text-sm font-medium text-slate-700">Priority</label>
                <select id="notice-priority" value={priority} onChange={(event) => setPriority(event.target.value as NoticePriority)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                  {PRIORITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="notice-description" className="mb-1 block text-sm font-medium text-slate-700">Description / full message</label>
              <textarea id="notice-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={5} maxLength={10_000} required className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
            </div>
            <div>
              <label htmlFor="notice-attachments" className="mb-1 block text-sm font-medium text-slate-700">Attachments (up to 5 files, 10 MB each)</label>
              <input ref={fileInput} id="notice-attachments" type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.gif,.webp" onChange={(event) => setAttachments(Array.from(event.target.files ?? []))} className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium" />
              {attachments.length > 0 && <p className="mt-1 text-xs text-slate-500">{attachments.map((file) => file.name).join(' · ')}</p>}
            </div>
            {publishNotice.isError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{publishNotice.error instanceof Error ? publishNotice.error.message : 'Could not publish this notice.'}</p>}
            {publishNotice.isSuccess && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">Notice published successfully to {publishNotice.data.notice.collegeName}.</p>}
            <Button type="submit" disabled={publishNotice.isPending || !collegeId || colleges.length === 0}>
              {publishNotice.isPending ? 'Publishing…' : <><Megaphone size={16} /> Publish Notice</>}
            </Button>
          </form>
        </Card>
      )}

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><BellRing size={17} /> {trainer ? 'Your published notices' : 'College notices'}</h2>
        {isError ? <Card><p className="text-sm text-red-700">Could not load notices. <button className="font-semibold underline" onClick={() => void refetch()}>Try again</button></p></Card> : null}
        {notices.length === 0 && !isError ? <Card><p className="text-sm text-slate-500">No notices have been published yet.</p></Card> : null}
        {notices.map((notice) => <NoticeCard key={notice.id} notice={notice} href={`${routeBase}/${notice.id}`} />)}
      </section>
    </div>
  );
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function NoticeDetailPage() {
  const { user } = useAuth();
  const { id } = useParams();
  const { data: notice, isLoading, isError, refetch } = useNotice(id);
  const [downloadError, setDownloadError] = useState('');
  const [openingAttachment, setOpeningAttachment] = useState<string | null>(null);

  if (isLoading) return <PageLoading />;
  if (!notice) return <Card><p className="text-sm text-red-700">{isError ? 'This notice is unavailable to your account.' : 'Notice not found.'} {isError && <button className="underline" onClick={() => void refetch()}>Try again</button>}</p></Card>;
  const noticeId = notice.id;

  async function openAttachment(id: string) {
    setDownloadError('');
    setOpeningAttachment(id);
    try {
      const result = await apiRequest<{ url: string }>(`/api/notices/${noticeId}/attachments/${id}/download-url`);
      window.location.assign(result.url);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'Could not open attachment.');
    } finally {
      setOpeningAttachment(null);
    }
  }

  const routeBase = basePath(user?.role);
  return (
    <div className="space-y-5">
      <PageHeader title="Notice details" subtitle={`${notice.collegeName} · Published ${new Date(notice.publishedAt).toLocaleString()}`} />
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-xl font-semibold text-slate-900">{notice.title}</h1><p className="mt-1 text-sm text-slate-500">Published by {notice.publisher.name}</p></div>
          <div className="flex flex-wrap gap-2"><Badge tone="blue">{categoryLabel(notice.category)}</Badge><Badge tone={priorityTone(notice.priority)}>{notice.priority}</Badge></div>
        </div>
        {notice.priority === 'urgent' && <p className="mt-4 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-800"><ShieldAlert size={16} /> Urgent notice</p>}
        {notice.priority === 'important' && <p className="mt-4 flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-800"><AlertTriangle size={16} /> Important information</p>}
        <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-slate-700">{notice.description}</p>
        {notice.attachments.length > 0 && <div className="mt-6 border-t border-slate-100 pt-4"><h2 className="mb-2 text-sm font-semibold text-slate-800">Attachments</h2><div className="space-y-2">{notice.attachments.map((file) => <button key={file.id} type="button" onClick={() => void openAttachment(file.id)} disabled={openingAttachment === file.id} className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:opacity-60"><span className="truncate">{file.fileName}<span className="ml-2 text-xs text-slate-400">{formatBytes(file.bytes)}</span></span><span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-700">{openingAttachment === file.id ? 'Opening…' : <><FileDown size={14} /> Open</>}</span></button>)}</div>{downloadError && <p role="alert" className="mt-2 text-sm text-red-700">{downloadError}</p>}</div>}
      </Card>
      <Link to={routeBase} className="text-sm font-medium text-blue-700 hover:underline">← Back to notices</Link>
    </div>
  );
}
