import { CalendarDays, MapPin, PartyPopper, Users } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import { useEvents } from '../../features/batches/EventsManager';

export function EventsPage() {
  const eventsQuery = useEvents();
  const now = Date.now();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Events"
        subtitle="Browse events hosted for your college. Event management and registration are not available in this view."
      />
      <Card>
        <QueryState
          isLoading={eventsQuery.isLoading}
          error={eventsQuery.error}
          onRetry={() => void eventsQuery.refetch()}
        >
          {(eventsQuery.data ?? []).length === 0 ? (
            <EmptyState icon={<PartyPopper size={25} />} title="No events available" />
          ) : (
            <div className="divide-y divide-slate-100">
              {(eventsQuery.data ?? []).map((event) => {
                const upcoming = new Date(event.scheduledAt).getTime() >= now;
                return (
                  <article key={event.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="font-semibold text-slate-900">{event.title}</h2>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays size={12} />
                            {new Date(event.scheduledAt).toLocaleString('en-IN', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                          {event.venue && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={12} /> {event.venue}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={upcoming ? 'green' : 'slate'}>{upcoming ? 'Upcoming' : 'Past'}</Badge>
                        <Badge tone="purple">{event.type}</Badge>
                      </div>
                    </div>
                    {event.description && (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                        {event.description}
                      </p>
                    )}
                    <p className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500">
                      <Users size={12} /> {event.registeredCount} registered
                      {event.collegeName ? ` · ${event.collegeName}` : ''}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
