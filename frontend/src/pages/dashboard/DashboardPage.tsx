import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { dashboardApi } from '../../api/dashboard';
import type { DashboardStats } from '../../api/types';
import { useAuth } from '../../auth/useAuth';
import { Icon } from '../../components/Icon';
import { greeting, plural } from '../../lib/format';
import { AdminSection } from './AdminSection';
import { MySection } from './MySection';
import './dashboard.css';

const priorityOrder = ['Critical', 'High', 'Medium', 'Low'] as const;

function summary(stats: DashboardStats): string {
  const parts = [
    stats.overdue ? `${plural(stats.overdue, 'task')} overdue` : '',
    stats.dueToday ? `${plural(stats.dueToday, 'task')} due today` : '',
  ].filter(Boolean);
  return parts.length ? `${parts.join(' and ')}.` : 'Nothing is overdue or due today.';
}

export function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const stats = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: ({ signal }) => dashboardApi.stats(signal),
  });
  const firstName = user?.fullName.split(' ')[0] ?? '';

  return (
    <div className="dashboard">
      <div className="pagehead rise">
        <div>
          <p className="eyebrow">{isAdmin ? 'Admin dashboard' : 'My dashboard'}</p>
          <h1>
            {greeting(new Date())}, {firstName}
          </h1>
          <p>
            {stats.data
              ? summary(stats.data)
              : isAdmin
                ? 'Here is how the team is doing.'
                : 'Here is how your tasks are doing.'}
          </p>
        </div>
      </div>

      {stats.isPending ? (
        <div className="stat-grid" aria-busy="true" aria-label="Loading dashboard">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton" style={{ height: 104 }} />
          ))}
        </div>
      ) : stats.isError ? (
        <div className="panel glass state" role="alert">
          <h2>We could not load your dashboard</h2>
          <p className="muted">{stats.error.message}</p>
          <button type="button" className="btn" onClick={() => void stats.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <StatsView stats={stats.data} isAdmin={isAdmin} />
      )}

      {isAdmin ? <AdminSection /> : <MySection />}
    </div>
  );
}

function StatsView({ stats, isAdmin }: { stats: DashboardStats; isAdmin: boolean }) {
  const open = stats.pending + stats.inProgress;
  const tiles = [
    { label: 'Pending', value: stats.pending, dot: 'var(--status-pending)', to: '/tasks?status=Pending' },
    { label: 'In progress', value: stats.inProgress, dot: 'var(--indigo)', to: '/tasks?status=InProgress' },
    { label: 'Completed', value: stats.completed, dot: 'var(--teal)', to: '/tasks?status=Completed' },
    {
      label: 'Overdue',
      value: stats.overdue,
      dot: 'var(--coral)',
      to: '/tasks?overdue=true',
      alert: stats.overdue > 0,
    },
  ];
  const maxPriority = Math.max(1, ...priorityOrder.map((p) => stats.byPriority[p] ?? 0));
  const rate = Math.round(stats.completionRate);

  return (
    <>
      <div className="stat-grid">
        {tiles.map((tile, i) => (
          <Link
            key={tile.label}
            to={tile.to}
            className="stat glass rise"
            aria-label={`${tile.label}: ${tile.value}`}
            style={{ ['--i' as string]: i + 1 }}
          >
            <span>
              <i className="dot" style={{ background: tile.dot }} />
              {tile.label}
            </span>
            <b className={tile.alert ? 'alert' : undefined}>{tile.value}</b>
          </Link>
        ))}
      </div>

      <div className="dash-grid">
        <section
          className="panel glass rise"
          style={{ ['--i' as string]: 5 }}
          aria-labelledby="progress-title"
        >
          <div className="panel-head">
            <div>
              <h2 id="progress-title">Progress</h2>
              <p>{isAdmin ? 'Every task in the team' : 'Tasks you created or that are assigned to you'}</p>
            </div>
          </div>
          <div className="kpi">
            <b>{rate}%</b>
            <span>
              {stats.completed} of {stats.total} tasks completed
            </span>
          </div>
          <div
            className="meter"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={rate}
            aria-label="Completion rate"
          >
            <em className="grow-x" style={{ width: `${rate}%` }} />
          </div>
          <dl className="facts">
            <div>
              <dt>Open</dt>
              <dd>{open}</dd>
            </div>
            <div>
              <dt>Due today</dt>
              <dd>{stats.dueToday}</dd>
            </div>
            <div>
              <dt>Due in the next 7 days</dt>
              <dd>{stats.dueThisWeek}</dd>
            </div>
          </dl>
        </section>

        <section
          className="panel glass rise"
          style={{ ['--i' as string]: 6 }}
          aria-labelledby="priority-title"
        >
          <div className="panel-head">
            <div>
              <h2 id="priority-title">Tasks by priority</h2>
              <p>Click a priority to see those tasks</p>
            </div>
          </div>
          <ul className="bars">
            {priorityOrder.map((priority) => {
              const count = stats.byPriority[priority] ?? 0;
              return (
                <li key={priority}>
                  <Link
                    to={`/tasks?priority=${priority}`}
                    className="bar"
                    aria-label={`${priority}: ${count}`}
                  >
                    <span>{priority}</span>
                    <i>
                      <em
                        className={`grow-x bar-${priority}`}
                        style={{ width: `${(count * 100) / maxPriority}%` }}
                      />
                    </i>
                    <b>{count}</b>
                  </Link>
                </li>
              );
            })}
          </ul>
          {stats.total === 0 ? (
            <p className="muted empty-hint">
              <Icon name="plus" /> No tasks yet. Tasks you create will show up here.
            </p>
          ) : null}
        </section>
      </div>
    </>
  );
}
