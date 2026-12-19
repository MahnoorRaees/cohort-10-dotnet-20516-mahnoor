import { Link } from 'react-router';
import type { RecentActivity } from '../../api/types';
import { formatDateTime } from '../../lib/tasks';

/** The latest changes, newest first. Each entry links to its task. */
export function ActivityFeed({ entries, empty }: { entries: RecentActivity[]; empty: string }) {
  if (entries.length === 0) {
    return <p className="muted empty-hint">{empty}</p>;
  }

  return (
    <ol className="feed">
      {entries.map((entry) => (
        <li key={entry.id}>
          <p>
            <b>{entry.user?.fullName ?? 'Someone'}</b> <span>{entry.details}</span>
          </p>
          <p className="feed-meta">
            <Link to={`/tasks/${entry.taskId}`}>{entry.taskTitle}</Link>
            <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
          </p>
        </li>
      ))}
    </ol>
  );
}
