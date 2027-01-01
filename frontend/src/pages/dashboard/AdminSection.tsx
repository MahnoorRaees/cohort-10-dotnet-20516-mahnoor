import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { dashboardApi } from '../../api/dashboard';
import type { AdminOverview } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { plural } from '../../lib/format';
import { ActivityFeed } from './ActivityFeed';
import { Figures } from './Figures';
import { SectionState } from './SectionState';

/** The Admin dashboard's own part: the team, who is busy, and what changed. The figures go under the workload. */
export function AdminSection({ children }: { children: ReactNode }) {
  const overview = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: ({ signal }) => dashboardApi.admin(signal),
  });

  if (overview.isPending || overview.isError) {
    return (
      <>
        <SectionState query={overview} label="team overview" />
        <div className="dash-grid">{children}</div>
      </>
    );
  }

  return <AdminView overview={overview.data}>{children}</AdminView>;
}

function AdminView({ overview, children }: { overview: AdminOverview; children: ReactNode }) {
  const { users } = overview;
  const maxOpen = Math.max(1, ...overview.workload.map((w) => w.open));

  return (
    <>
      <Figures
        title="Team"
        items={[
          {
            label: 'People',
            value: users.total,
            hint: `${plural(users.admins, 'admin')}, ${plural(users.users, 'user')}`,
            to: '/admin',
          },
          {
            label: 'New in the last 7 days',
            value: users.newLast7Days,
            hint: 'Accounts created',
            to: '/admin',
          },
          {
            label: 'Open and unassigned',
            value: overview.unassignedOpen,
            hint: overview.unassignedOpen
              ? 'Waiting for someone to own them'
              : 'Every open task has an owner',
            to: '/tasks?view=list',
            alert: overview.unassignedOpen > 0,
          },
        ]}
      />

      <div className="dash-grid">
        <div>
          <section aria-labelledby="workload-title">
            <div className="panel-head">
              <div>
                <h2 id="workload-title">Workload</h2>
                <p>Open tasks per person, busiest first</p>
              </div>
              <Link to="/admin" className="btn btn-sm">
                Manage users
              </Link>
            </div>
            {overview.workload.length === 0 ? (
              <p className="muted">No one has an account yet.</p>
            ) : (
              <ul className="rows workload">
                {overview.workload.map((person) => (
                  <li key={person.userId}>
                    <Link
                      to={`/tasks?view=list&assignee=${person.userId}`}
                      aria-label={`${person.fullName}: ${plural(person.open, 'open task')}, ${person.overdue} overdue`}
                    >
                      <Avatar id={person.userId} name={person.fullName} size={38} />
                      <span className="row-text">
                        <b>{person.fullName}</b>
                        <small>
                          {person.inProgress} in progress, {person.completedLast7Days} done in 7 days
                        </small>
                      </span>
                      <i className="load" aria-hidden="true">
                        <em className="grow-x" style={{ width: `${(person.open * 100) / maxOpen}%` }} />
                      </i>
                      <span className="nums">
                        <b>{person.open}</b>
                        {person.overdue ? <em className="late">{person.overdue} late</em> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {children}
        </div>

        <section aria-labelledby="team-activity-title">
          <div className="panel-head">
            <div>
              <h2 id="team-activity-title">Recent activity</h2>
              <p>The latest changes across the team</p>
            </div>
          </div>
          <ActivityFeed entries={overview.recentActivity} empty="Nothing has happened yet." />
        </section>
      </div>
    </>
  );
}
