import { useState, type FormEvent } from 'react';
import { Building2, Layers, MapPin, Plus, Users } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageLoading } from '../../components/ui/PageLoading';
import { EmptyState, LABEL_CLASS, PageHeader, SELECT_CLASS } from '../../components/ui/PageHeader';
import { useBatches, useColleges, useCreateCollege, usePeople } from '../../features/batches/api';
import { errorText } from '../../features/batches/errorText';

const TIER_TONE = { bronze: 'amber', silver: 'slate', gold: 'purple' } as const;

export function CollegesPage() {
  const { data: colleges = [], isLoading } = useColleges();
  const { data: students = [] } = usePeople('student');
  const { data: trainers = [] } = usePeople('trainer');
  const { data: mentors = [] } = usePeople('mentor');
  const { data: batches = [] } = useBatches();
  const createCollege = useCreateCollege();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', location: '', partnerTier: 'bronze' });
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 2) return setError('Enter the college name.');
    try {
      await createCollege.mutateAsync({ name: form.name.trim(), location: form.location.trim() || undefined, partnerTier: form.partnerTier });
      setOpen(false);
      setForm({ name: '', location: '', partnerTier: 'bronze' });
    } catch (err) {
      setError(errorText(err, "The college couldn't be created."));
    }
  }

  if (isLoading) return <PageLoading />;

  const count = <T extends { collegeId: string | null }>(rows: T[], id: string) => rows.filter((r) => r.collegeId === id).length;

  return (
    <div>
      <PageHeader
        title="College Management"
        subtitle="Partner colleges with their students, faculty and batches."
        actions={<Button onClick={() => setOpen(true)}><Plus size={16} /> Add College</Button>}
      />
      {colleges.length === 0 ? (
        <EmptyState icon={<Building2 size={26} />} title="No colleges yet" action={<Button onClick={() => setOpen(true)}><Plus size={16} /> Add College</Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {colleges.map((c) => (
            <Card key={c.id}>
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{c.name}</p>
                  <p className="flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} /> {c.location || 'Location not set'}</p>
                </div>
                <Badge tone={TIER_TONE[c.partnerTier]}>{c.partnerTier}</Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Stat icon={<Users size={13} />} label="Students" value={count(students, c.id)} />
                <Stat icon={<Layers size={13} />} label="Batches" value={batches.filter((b) => b.collegeId === c.id).length} />
                <Stat label="Trainers" value={count(trainers, c.id)} />
                <Stat label="Mentors" value={count(mentors, c.id)} />
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="space-y-3" noValidate>
          <h2 className="text-lg font-semibold text-slate-900">Add College</h2>
          <div>
            <label className={LABEL_CLASS}>College name</label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Location</label>
            <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="City, State" />
          </div>
          <div>
            <label className={LABEL_CLASS}>Partner tier</label>
            <select className={SELECT_CLASS} value={form.partnerTier} onChange={(e) => setForm({ ...form, partnerTier: e.target.value })}>
              <option value="bronze">Bronze</option>
              <option value="silver">Silver</option>
              <option value="gold">Gold</option>
            </select>
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createCollege.isPending}>{createCollege.isPending ? 'Saving…' : 'Add College'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function Stat({ icon, label, value }: { icon?: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <p className="flex items-center gap-1 text-slate-500">{icon}{label}</p>
      <p className="text-base font-semibold text-slate-800">{value}</p>
    </div>
  );
}
