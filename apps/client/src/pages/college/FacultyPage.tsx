import { useState } from 'react';
import { Search, UserRoundCog } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Tabs } from '../../components/ui/Tabs';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { useCollegeFacultyDetails } from '../../features/college/api';
import { formatDate } from '../../features/batches/format';

type Tab = 'all' | 'trainer' | 'mentor';

export function FacultyPage() {
  const query = useCollegeFacultyDetails();
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const rows = (query.data ?? []).filter(
    (f) => (tab === 'all' || f.role === tab) && (!q || f.name.toLowerCase().includes(q) || f.email.toLowerCase().includes(q))
  );
  const count = (r: Tab) => (query.data ?? []).filter((f) => r === 'all' || f.role === r).length;

  return (
    <div>
      <PageHeader title="Trainers & Mentors" subtitle="Faculty at your college with their courses, batches and student load." />
      <Card>
        <p className="mb-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          Read-only directory. College Admins can view faculty information but cannot edit profiles or manage accounts here.
        </p>
        <Tabs<Tab> tabs={[{ value: 'all', label: `All (${count('all')})` }, { value: 'trainer', label: `Trainers (${count('trainer')})` }, { value: 'mentor', label: `Mentors (${count('mentor')})` }]} value={tab} onChange={setTab} />
        <div className="relative my-4">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
          {rows.length === 0 ? (
            <EmptyState icon={<UserRoundCog size={26} />} title="No faculty found" />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {rows.map((f) => (
                <div key={f.userId} className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{f.name}</p>
                      <p className="truncate text-xs text-slate-500">{f.email}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Badge tone={f.role === 'trainer' ? 'blue' : 'purple'}>{f.role}</Badge>
                      <Badge tone={f.status === 'active' ? 'green' : f.status === 'suspended' ? 'red' : 'amber'}>
                        {f.status === 'active' ? 'verified' : f.status === 'pending_verification' ? 'unverified' : 'suspended'}
                      </Badge>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-slate-50 p-2"><p className="text-base font-semibold text-slate-800">{f.studentCount}</p>{f.role === 'trainer' ? 'students' : 'mentees'}</div>
                    <div className="rounded-lg bg-slate-50 p-2"><p className="text-base font-semibold text-slate-800">{f.batches.length}</p>batches</div>
                    <div className="rounded-lg bg-slate-50 p-2"><p className="text-base font-semibold text-slate-800">{f.teams}</p>teams</div>
                  </div>
                  {f.courses.length > 0 && <p className="mt-2 text-xs text-slate-600"><span className="font-medium">Courses:</span> {f.courses.map((c) => c.title).join(', ')}</p>}
                  {f.batches.length > 0 && <p className="mt-1 text-xs text-slate-600"><span className="font-medium">Batches:</span> {f.batches.map((b) => b.name).join(', ')}</p>}
                  <p className="mt-1 text-[11px] text-slate-400">Last login: {f.lastLoginAt ? formatDate(f.lastLoginAt) : 'never'}</p>
                </div>
              ))}
            </div>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
