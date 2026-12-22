import { useState, type FormEvent } from 'react';
import { CalendarPlus, MapPin, Users } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventDto } from '@forge-loom/shared-types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, LABEL_CLASS, SELECT_CLASS, TEXTAREA_CLASS } from '../../components/ui/PageHeader';
import { apiRequest } from '../../lib/apiClient';
import { errorText } from './errorText';

type EventType = 'hackathon' | 'seminar' | 'workshop' | 'other';

export function useEvents() {
  return useQuery({
    queryKey: ['events'],
    queryFn: () => apiRequest<{ events: EventDto[] }>('/api/events').then((r) => r.events),
  });
}

export function useHostEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; type: EventType; scheduledAt: string; venue?: string; description?: string }) =>
      apiRequest<{ event: EventDto }>('/api/events', { method: 'POST', body: input }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['events'] }),
  });
}

/** College Admin: host an event (saved via POST /api/events) — appears on students' Events page. */
export function HostEventForm({ compact = false }: { compact?: boolean }) {
  const hostEvent = useHostEvent();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<EventType>('workshop');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');
  const [venue, setVenue] = useState('');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (title.trim().length < 2) return setMessage({ ok: false, text: 'Enter an event title.' });
    if (!date) return setMessage({ ok: false, text: 'Pick a date.' });
    const scheduledAt = new Date(`${date}T${time || '10:00'}`);
    if (scheduledAt < new Date()) return setMessage({ ok: false, text: 'Pick a date and time in the future.' });
    try {
      await hostEvent.mutateAsync({
        title: title.trim(),
        type,
        scheduledAt: scheduledAt.toISOString(),
        venue: venue.trim() || undefined,
        description: description.trim() || undefined,
      });
      setTitle('');
      setDate('');
      setVenue('');
      setDescription('');
      setMessage({ ok: true, text: 'Event published — students can now see and register for it.' });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, "The event couldn't be created.") });
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <div>
        <label className={LABEL_CLASS}>Title</label>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="AI Hackathon 2027" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className={LABEL_CLASS}>Type</label>
          <select className={SELECT_CLASS} value={type} onChange={(e) => setType(e.target.value as EventType)}>
            <option value="workshop">Workshop</option>
            <option value="seminar">Seminar</option>
            <option value="hackathon">Hackathon</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className={LABEL_CLASS}>Date</label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label className={LABEL_CLASS}>Time</label>
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      </div>
      {!compact && (
        <>
          <div>
            <label className={LABEL_CLASS}>Venue</label>
            <Input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Main auditorium" />
          </div>
          <div>
            <label className={LABEL_CLASS}>Description</label>
            <textarea rows={3} className={TEXTAREA_CLASS} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </>
      )}
      <Button type="submit" disabled={hostEvent.isPending}>{hostEvent.isPending ? 'Publishing…' : 'Host Event'}</Button>
      {message && <p className={`text-xs ${message.ok ? 'text-green-600' : 'text-red-600'}`}>{message.text}</p>}
    </form>
  );
}

export function EventsList() {
  const { data: events = [], isLoading } = useEvents();
  const upcoming = events.filter((e) => new Date(e.scheduledAt) >= new Date());
  if (isLoading) return <div className="flex justify-center py-6"><Spinner /></div>;
  if (upcoming.length === 0) return <EmptyState icon={<CalendarPlus size={24} />} title="No upcoming events" />;
  return (
    <div className="divide-y divide-slate-100">
      {upcoming.map((e) => (
        <div key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
          <div className="min-w-0">
            <p className="font-medium text-slate-800">{e.title}</p>
            <p className="text-xs text-slate-500">
              {new Date(e.scheduledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              {e.venue && <span className="ml-2 inline-flex items-center gap-0.5"><MapPin size={11} /> {e.venue}</span>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="purple">{e.type}</Badge>
            <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Users size={12} /> {e.registeredCount}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function EventsPanel() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900"><CalendarPlus size={16} /> Host an event</h2>
        <HostEventForm />
      </Card>
      <Card>
        <h2 className="mb-4 font-semibold text-slate-900">Upcoming events</h2>
        <EventsList />
      </Card>
    </div>
  );
}
