import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { dashboardApi } from '../../api/dashboard';
import type { DashboardStats } from '../../api/types';
import { useAuth } from '../../auth/useAuth';
import { AdminSection } from './AdminSection';
import { Hero } from './Hero';
import { MySection } from './MySection';
import { NextMoves } from './NextMoves';
import './dashboard.css';

const priorityOrder = ['Critical', 'High', 'Medium', 'Low'] as const;

export function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const stats = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: ({ signal }) => dashboardApi.stats(signal),
  });
  const firstName = user?.fullName.split(' ')[0] ?? '';
  const figures = stats.data ? <StatsView stats={stats.data} isAdmin={isAdmin} /> : null;

  return (
    <div className="dashboard">
      <Hero firstName={firstName} isAdmin={isAdmin} stats={stats} />
      {stats.isError ? (
        <div className="panel surface state" role="alert">
          <h2>We could not load your dashboard</h2>
          <p className="muted">{stats.error.message}</p>
          <button type="button" className="btn" onClick={() => void stats.refetch()}>
            Try again
          </button>
        </div>
      ) : null}
      {isAdmin ? (
        <>
          <NextMoves />
          <AdminSection>{figures}</AdminSection>
        </>
      ) : (
        <MySection>{figures}</MySection>
      )}
    </div>
  );
}

function StatsView({ stats, isAdmin }: { stats: DashboardStats; isAdmin: boolean }) {
  const maxPriority = Math.max(1, ...priorityOrder.map((p) => stats.byPriority[p] ?? 0));
  const rate = Math.round(stats.completionRate);

  return (
    <>
      <section aria-labelledby="progress-title">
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
        <dl className="figures">
          <div>
            <dt>Open</dt>
            <dd>{stats.pending + stats.inProgress}</dd>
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

      <section aria-labelledby="priority-title">
        <div className="panel-head">
          <div>
            <h2 id="priority-title">Tasks by priority</h2>
            <p>Pick a priority to see those tasks</p>
          </div>
        </div>
        <ul className="bars">
          {priorityOrder.map((priority) => {
            const count = stats.byPriority[priority] ?? 0;
            return (
              <li key={priority}>
                <Link to={`/tasks?priority=${priority}`} className="bar" aria-label={`${priority}: ${count}`}>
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
          <p className="muted">No tasks yet. Tasks you create will show up here.</p>
        ) : null}
      </section>
    </>
  );
}
