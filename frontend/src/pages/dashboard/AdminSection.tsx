import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { dashboardApi } from '../../api/dashboard';
import type { AdminOverview } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { plural } from '../../lib/format';
import { ActivityFeed } from './ActivityFeed';
import { SectionState } from './SectionState';

/** The Admin dashboard's own part: the team, who is busy, and what changed. */
export function AdminSection() {
  const overview = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: ({ signal }) => dashboardApi.admin(signal),
  });

  if (overview.isPending || overview.isError) {
    return <SectionState query={overview} label="team overview" />;
  }

  return <AdminView overview={overview.data} />;
}

function AdminView({ overview }: { overview: AdminOverview }) {
  const { users } = overview;
  const tiles = [
    {
      label: 'People',
      value: users.total,
      hint: `${plural(users.admins, 'admin')} · ${plural(users.users, 'user')}`,
      to: '/admin',
    },
    { label: 'New in the last 7 days', value: users.newLast7Days, hint: 'Accounts created', to: '/admin' },
    {
      label: 'Open and unassigned',
      value: overview.unassignedOpen,
      hint: overview.unassignedOpen ? 'Waiting for someone to own them' : 'Every open task has an owner',
      to: '/tasks?view=list',
      alert: overview.unassignedOpen > 0,
    },
  ];
  const maxOpen = Math.max(1, ...overview.workload.map((w) => w.open));

  return (
    <>
      <h2 className="section-title rise" style={{ ['--i' as string]: 7 }}>
        Team
      </h2>
      <div className="stat-grid three">
        {tiles.map((tile, i) => (
          <Link
            key={tile.label}
            to={tile.to}
            className="stat glass rise"
            aria-label={`${tile.label}: ${tile.value}`}
            style={{ ['--i' as string]: i + 8 }}
          >
            <span>{tile.label}</span>
            <b className={tile.alert ? 'alert' : undefined}>{tile.value}</b>
            <small>{tile.hint}</small>
          </Link>
        ))}
      </div>

      <div className="dash-grid">
        <section
          className="panel glass rise"
          style={{ ['--i' as string]: 11 }}
          aria-labelledby="workload-title"
        >
          <div className="panel-head">
            <div>
              <h2 id="workload-title">Workload</h2>
              <p>Open tasks per person, busiest first</p>
            </div>
            <Link to="/admin" className="btn btn-ghost btn-sm">
              Manage users
            </Link>
          </div>
          {overview.workload.length === 0 ? (
            <p className="muted empty-hint">No one has an account yet.</p>
          ) : (
            <ul className="workload">
              {overview.workload.map((person) => (
                <li key={person.userId}>
                  <Link
                    to={`/tasks?view=list&assignee=${person.userId}`}
                    aria-label={`${person.fullName}: ${plural(person.open, 'open task')}, ${person.overdue} overdue`}
                  >
                    <Avatar id={person.userId} name={person.fullName} size={30} />
                    <span className="who">
                      <b>{person.fullName}</b>
                      <small>
                        {person.inProgress} in progress · {person.completedLast7Days} done in 7 days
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

        <section
          className="panel glass rise"
          style={{ ['--i' as string]: 12 }}
          aria-labelledby="team-activity-title"
        >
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
