import type { DashboardStats } from '../api/types';
import { plural } from './format';

/** The one line that says how the work is going. */
export function headline(stats: DashboardStats): string {
  if (stats.inProgress > 0) return `${plural(stats.inProgress, 'task')} on the move`;
  if (stats.pending > 0) return `${plural(stats.pending, 'task')} ready to roll`;
  return stats.total > 0 ? 'Every task is done' : 'Nothing on the track yet';
}

export function dueSummary(stats: DashboardStats): string {
  const parts = [
    stats.overdue ? `${plural(stats.overdue, 'task')} overdue` : '',
    stats.dueToday ? `${plural(stats.dueToday, 'task')} due today` : '',
  ].filter(Boolean);
  return parts.length ? `${parts.join(' and ')}.` : 'Nothing is overdue or due today.';
}
