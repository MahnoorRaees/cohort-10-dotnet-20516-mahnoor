import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { DashboardStats } from '../../api/types';
import { Marble, type MarbleColour } from '../../components/Marble';
import { dueSummary, headline } from '../../lib/dashboard';
import { greeting } from '../../lib/format';
import { MarbleRun } from '../../scene/MarbleRun';

interface Props {
  firstName: string;
  isAdmin: boolean;
  stats: UseQueryResult<DashboardStats>;
}

/** The top of the dashboard: the marble run with today's numbers on it. */
export function Hero({ firstName, isAdmin, stats }: Props) {
  const data = stats.data;
  const labels: { of: MarbleColour; text: string; value: number | undefined; to: string }[] = [
    { of: 'Pending', text: 'Pending', value: data?.pending, to: '/tasks?status=Pending' },
    { of: 'InProgress', text: 'In progress', value: data?.inProgress, to: '/tasks?status=InProgress' },
    { of: 'Completed', text: 'Completed', value: data?.completed, to: '/tasks?status=Completed' },
    { of: 'Overdue', text: 'Overdue', value: data?.overdue, to: '/tasks?overdue=true' },
  ];

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="hello">
          {greeting(new Date())}, {firstName}
        </p>
        <h1 id="hero-title">{data ? headline(data) : isAdmin ? "Your team's tasks" : 'Your tasks'}</h1>
        {data ? <p className="hero-due">{dueSummary(data)}</p> : null}
        <p className="hero-about">
          A marble is a task. It waits at the top, rolls while someone works on it, and lands in the bowl when
          it is done. Late tasks add a red one.
        </p>
        <Link to="/tasks/new" className="btn btn-primary">
          New task
        </Link>
      </div>
      <div className="run">
        <MarbleRun counts={data} />
        <ul className="run-labels">
          {labels.map((label) => (
            <li key={label.of} className={`run-label at-${label.of}`}>
              {label.value === undefined ? null : (
                <Link to={label.to} aria-label={`${label.text}: ${label.value}`}>
                  <b>{label.value}</b>
                  <span>
                    <Marble of={label.of} size={18} />
                    {label.text}
                  </span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
