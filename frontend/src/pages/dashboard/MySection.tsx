import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { dashboardApi } from '../../api/dashboard';
import type { MyOverview } from '../../api/types';
import { Icon } from '../../components/Icon';
import { PriorityChip } from '../../components/TaskChips';
import { formatDueDate } from '../../lib/tasks';
import { ActivityFeed } from './ActivityFeed';
import { SectionState } from './SectionState';

/** The User dashboard's own part: what to do next, and what changed on their tasks. */
export function MySection() {
  const overview = useQuery({
    queryKey: ['dashboard', 'me'],
    queryFn: ({ signal }) => dashboardApi.me(signal),
  });

  if (overview.isPending || overview.isError) {
    return <SectionState query={overview} label="your work" />;
  }

  return <MyView overview={overview.data} />;
}

function MyView({ overview }: { overview: MyOverview }) {
  const tiles = [
    { label: 'Assigned to me', value: overview.assignedToMeOpen, hint: 'Open tasks you own' },
    { label: 'Created by me', value: overview.createdByMeOpen, hint: 'Open tasks you made' },
    { label: 'Done in the last 7 days', value: overview.completedLast7Days, hint: 'Tasks assigned to you' },
  ];

  return (
    <>
      <h2 className="section-title rise" style={{ ['--i' as string]: 7 }}>
        My work
      </h2>
      <div className="stat-grid three">
        {tiles.map((tile, i) => (
          <Link
            key={tile.label}
            to="/tasks"
            className="stat glass rise"
            aria-label={`${tile.label}: ${tile.value}`}
            style={{ ['--i' as string]: i + 8 }}
          >
            <span>{tile.label}</span>
            <b>{tile.value}</b>
            <small>{tile.hint}</small>
          </Link>
        ))}
      </div>

      <div className="dash-grid">
        <section
          className="panel glass rise"
          style={{ ['--i' as string]: 11 }}
          aria-labelledby="upnext-title"
        >
          <div className="panel-head">
            <div>
              <h2 id="upnext-title">Up next</h2>
              <p>Your open tasks, most urgent first</p>
            </div>
          </div>
          {overview.upNext.length === 0 ? (
            <div className="empty-hint column">
              <p className="muted">Nothing assigned to you is open. Nice work.</p>
              <Link to="/tasks/new" className="btn btn-primary btn-sm">
                <Icon name="plus" /> New task
              </Link>
            </div>
          ) : (
            <ul className="upnext">
              {overview.upNext.map((task) => (
                <li key={task.id}>
                  <Link to={`/tasks/${task.id}`}>
                    <span className="title">{task.title}</span>
                    <PriorityChip priority={task.priority} />
                    <span className={task.isOverdue ? 'due late' : 'due'}>
                      <Icon name="calendar" />
                      {task.isOverdue
                        ? `Overdue · ${formatDueDate(task.dueDate)}`
                        : formatDueDate(task.dueDate)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          className="panel glass rise"
          style={{ ['--i' as string]: 12 }}
          aria-labelledby="my-activity-title"
        >
          <div className="panel-head">
            <div>
              <h2 id="my-activity-title">Recent activity</h2>
              <p>Changes to tasks you created or own</p>
            </div>
          </div>
          <ActivityFeed entries={overview.recentActivity} empty="No changes to your tasks yet." />
        </section>
      </div>
    </>
  );
}
