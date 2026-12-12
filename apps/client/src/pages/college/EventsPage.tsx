import { PageHeader } from '../../components/ui/PageHeader';
import { EventsPanel } from '../../features/batches/EventsManager';

export function EventsPage() {
  return (
    <div>
      <PageHeader title="Events" subtitle="Host workshops, seminars and hackathons for your students." />
      <EventsPanel />
    </div>
  );
}
