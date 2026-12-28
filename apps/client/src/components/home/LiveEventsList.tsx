import { useEffect, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export type LiveEvent = {
  id: string;
  month: string;
  day: string;
  title: string;
  timeLocation: string;
  icon: LucideIcon;
};

type Props = {
  events: LiveEvent[];
  visibleCount?: number;
  intervalMs?: number;
  children: (event: LiveEvent) => ReactNode;
};

export function LiveEventsList({
  events,
  visibleCount = 3,
  intervalMs = 3000,
  children,
}: Props) {
  const [start, setStart] = useState(0);
  const [paused, setPaused] = useState(false);
  const total = events.length;

  useEffect(() => {
    if (total <= visibleCount || paused) return;
    const id = window.setInterval(() => {
      setStart((s) => (s + 1) % total);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [total, visibleCount, paused, intervalMs]);

  const visible: LiveEvent[] = [];
  for (let k = 0; k < Math.min(visibleCount, total); k++) {
    const evt = events[(start + k) % total];
    if (evt) visible.push(evt);
  }

  return (
    <div
      className="flex flex-col divide-y divide-slate-100"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {visible.map((evt) => (
        <div key={evt.id}>{children(evt)}</div>
      ))}
    </div>
  );
}