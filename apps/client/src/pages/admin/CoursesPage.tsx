import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Eye, Pencil, Plus, Search, Users } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PageLoading } from '../../components/ui/PageLoading';
import { EmptyState, PageHeader, SELECT_CLASS, LoadError } from '../../components/ui/PageHeader';
import { useAdminCourses } from '../../features/batches/api';
import { errorText } from '../../features/batches/errorText';
import { useStudioPaths } from '../../features/course-admin/studioPaths';
import { formatCoursePrice } from '../../lib/formatPrice';

const STATUS_TONE = { draft: 'amber', published: 'green', archived: 'slate' } as const;
const PRIMARY = 'inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700';

export function CoursesPage() {
  const { data: courses = [], isLoading, error: coursesError, refetch: coursesRefetch } = useAdminCourses();
  const studio = useStudioPaths();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');

  if (isLoading) return <PageLoading />;

  const q = query.trim().toLowerCase();
  const filtered = courses.filter(
    (c) =>
      (!q || c.title.toLowerCase().includes(q) || (c.trainer?.name.toLowerCase().includes(q) ?? false) || (c.ownerName?.toLowerCase().includes(q) ?? false)) &&
      (!status || c.status === status)
  );

  return (
    <div>
      <PageHeader
        title="Course Management"
        subtitle="Every course on the platform. Create courses with the same editor Course Admins use."
        actions={<Link to={studio.create} className={PRIMARY}><Plus size={16} /> Create Course</Link>}
      />
      {coursesError && (
        <LoadError message={errorText(coursesError, "Couldn't load this page.")} onRetry={() => void coursesRefetch()} />
      )}
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search course, trainer or author" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select className={`${SELECT_CLASS} w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={<BookOpen size={26} />} title={courses.length === 0 ? 'No courses yet' : 'No courses match'} action={courses.length === 0 ? <Link to={studio.create} className={PRIMARY}><Plus size={16} /> Create Course</Link> : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Course</th>
                  <th className="px-3 py-2">Trainer</th>
                  <th className="px-3 py-2">Modules</th>
                  <th className="px-3 py-2">Students</th>
                  <th className="px-3 py-2">Batches</th>
                  <th className="px-3 py-2">Price</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="py-2 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-slate-800">{c.title}</p>
                      <p className="text-xs text-slate-500">
                        {c.deliveryMode === 'offline' ? 'Offline' : 'Online'} · by {c.ownedByMe ? 'you' : (c.ownerName ?? 'Course Admin')}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{c.trainer?.name ?? '—'}</td>
                    <td className="px-3 py-2.5 text-slate-700">{c.modules}</td>
                    <td className="px-3 py-2.5 text-slate-700"><span className="inline-flex items-center gap-1"><Users size={13} /> {c.activeStudents}</span></td>
                    <td className="px-3 py-2.5 text-slate-700">{c.batchCount}</td>
                    <td className="px-3 py-2.5 text-slate-600">{formatCoursePrice(c.price, c.currency)}</td>
                    <td className="px-3 py-2.5"><Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge></td>
                    <td className="py-2.5 pl-3">
                      {c.ownedByMe ? (
                        <div className="flex justify-end gap-1">
                          <Link to={studio.preview(c.id)} title="Preview" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><Eye size={14} /></Link>
                          <Link to={studio.edit(c.id)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"><Pencil size={13} /> Manage</Link>
                        </div>
                      ) : (
                        <p className="text-right text-[11px] text-slate-400">Managed by its author</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
