import { useMemo, useState } from 'react';
import { CalendarDays, Clock, MapPin, Users, CheckCircle2, Share2 } from 'lucide-react';
import { useEvents } from '../../features/student/hooks';
import type { EventStatus } from '../../features/student/types';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Tabs } from '../../components/ui/Tabs';
import { Button } from '../../components/ui/Button';
import { EventsGallery } from '../../components/events/EventsGallery';
type TabValue = 'all' | EventStatus;

const TABS: { value: TabValue; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'completed', label: 'Completed' },
];

const STATUS_BADGE: Record<EventStatus, { tone: 'blue' | 'green' | 'slate'; label: string }> = {
  upcoming: { tone: 'blue', label: 'Upcoming' },
  ongoing: { tone: 'green', label: 'Ongoing' },
  completed: { tone: 'slate', label: 'Completed' },
};

export function EventsPage() {
  const { data, isLoading } = useEvents();
  const [tab, setTab] = useState<TabValue>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [registered, setRegistered] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const events = data ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((event) => {
      const matchesTab = tab === 'all' || event.status === tab;
      const matchesQuery = q === '' || event.title.toLowerCase().includes(q);
      const matchesType = typeFilter === 'all' || event.type === typeFilter;
      return matchesTab && matchesQuery && matchesType;
    });
  }, [events, tab, query, typeFilter]);

  const selected = filtered.find((e) => e.id === selectedId) ?? filtered[filtered.length - 1];

  if (isLoading) {
    return (
      <div>
        <div className="mb-6 h-7 w-40 animate-pulse rounded bg-slate-200" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-96 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-96 animate-pulse rounded-xl bg-slate-200" />
        </div>
      </div>
    );
  }

  const isRegistered = selected ? (registered[selected.id] ?? false) : false;

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">Events</h1>
      <p className="mb-6 text-sm text-slate-500">Explore, learn and grow with exciting events.</p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-0">
          <div className="px-4 pt-2">
            <Tabs tabs={TABS} value={tab} onChange={setTab} />
          </div>
          <div className="px-4 pb-3">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search events..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            >
              <option value="all">All types</option>
              <option value="hackathon">Hackathon</option>
              <option value="seminar">Seminar</option>
              <option value="workshop">Workshop</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="flex flex-col divide-y divide-slate-100 p-4">
            {filtered.length === 0 && (
              <div className="px-4 py-10 text-center text-sm text-slate-500">
                No events found. Try a different search or filter.
              </div>
            )}
            {filtered.map((event) => {
              const badge = STATUS_BADGE[event.status];
              return (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => setSelectedId(event.id)}
                  className={`flex items-center gap-3 py-4 text-left first:pt-0 last:pb-0 ${
                    selected?.id === event.id ? 'text-blue-700' : ''
                  }`}
                >
                  <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                    <span className="text-xs font-medium">{event.monthLabel}</span>
                    <span className="text-sm font-bold">{event.dayLabel}</span>
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-slate-900">{event.title}</p>
                    <p className="text-xs text-slate-500">
                      {event.timeLabel} · {event.location}
                    </p>
                  </div>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </button>
              );
            })}
          </div>
        </Card>

        {selected && (
          <Card>
            <div className="relative mb-4 h-48 w-full overflow-hidden rounded-xl border border-slate-200">
              <img
                src="/images/forge-live/forge-classroom-wide.jpg"
                alt="FORGE Workshop Event"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
              <div className="absolute bottom-3 left-3 text-white">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                  Live Campus Event
                </span>
                <p className="text-sm font-bold">WinNovation FORGE Studio</p>
              </div>
            </div>
            <span className="mb-2 flex items-center gap-1 text-xs font-medium text-blue-600">
              <Users size={12} /> Featured Event
            </span>
            <h2 className="text-lg font-semibold text-slate-900">{selected.title}</h2>
            <p className="mt-2 text-sm text-slate-600">{selected.description}</p>

            <div className="my-4 grid grid-cols-2 gap-3 border-y border-slate-100 py-4 sm:grid-cols-4">
              <div className="text-center">
                <CalendarDays size={16} className="mx-auto mb-1 text-slate-400" />
                <p className="text-xs font-semibold text-slate-900">
                  {selected.dayLabel} {selected.monthLabel}
                </p>
              </div>
              <div className="text-center">
                <Clock size={16} className="mx-auto mb-1 text-slate-400" />
                <p className="text-xs font-semibold text-slate-900">{selected.timeLabel}</p>
              </div>
              <div className="text-center">
                <MapPin size={16} className="mx-auto mb-1 text-slate-400" />
                <p className="text-xs font-semibold text-slate-900">{selected.location}</p>
              </div>
              <div className="text-center">
                <Users size={16} className="mx-auto mb-1 text-slate-400" />
                <p className="text-xs font-semibold text-slate-900">{selected.participants}</p>
              </div>
            </div>

            <h3 className="mb-2 text-sm font-semibold text-slate-900">What to Expect</h3>
            <div className="mb-6 flex flex-col gap-2">
              {selected.whatToExpect.map((item) => (
                <span key={item} className="flex items-center gap-2 text-sm text-slate-600">
                  <CheckCircle2 size={14} className="text-green-600" /> {item}
                </span>
              ))}
            </div>

            <div className="flex gap-3">
              <Button
                className="flex-1"
                disabled={isRegistered}
                onClick={() => setRegistered((prev) => ({ ...prev, [selected.id]: true }))}
              >
                {isRegistered ? 'Registered' : 'Register Now'}
              </Button>
              <Button variant="secondary">
                <Share2 size={16} /> Share
              </Button>
            </div>
          </Card>
        )}
      </div>
      <EventsGallery />
    </div>
  );
}
