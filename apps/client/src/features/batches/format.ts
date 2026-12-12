import type { CohortPhase } from '@forge-loom/shared-types';
import type { BadgeTone } from '../../components/ui/Badge';

export const PHASE_LABEL: Record<CohortPhase, string> = {
  activation: 'Activation',
  bootcamp: 'Bootcamp',
  citadel: 'Citadel',
};

export const PHASE_TONE: Record<CohortPhase, BadgeTone> = {
  activation: 'slate',
  bootcamp: 'blue',
  citadel: 'purple',
};

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function batchStatus(start: string, end: string, now = new Date()): { label: string; tone: BadgeTone } {
  if (now < new Date(start)) return { label: 'Upcoming', tone: 'amber' };
  if (now > new Date(end)) return { label: 'Ended', tone: 'slate' };
  return { label: 'Running', tone: 'green' };
}
