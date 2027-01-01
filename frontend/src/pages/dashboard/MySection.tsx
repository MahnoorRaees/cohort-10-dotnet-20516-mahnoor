import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { dashboardApi } from '../../api/dashboard';
import type { MyOverview, TaskStatus, UpNextTask } from '../../api/types';
import { Marble } from '../../components/Marble';
import { PriorityChip } from '../../components/TaskChips';
import { formatDueDate } from '../../lib/tasks';
import { changeErrorMessage, useChangeStatus } from '../tasks/useTaskMutations';
import { ActivityFeed } from './ActivityFeed';
import { Figures } from './Figures';
import { SectionState } from './SectionState';

/** The User dashboard's own part: what to do next, and what changed. The figures go under the list. */
export function MySection({ children }: { children: ReactNode }) {
  const overview = useQuery({
    queryKey: ['dashboard', 'me'],
    queryFn: ({ signal }) => dashboardApi.me(signal),
  });

  if (overview.isPending || overview.isError) {
    return (
      <>
        <SectionState query={overview} label="your work" />
        <div className="dash-grid">{children}</div>
      </>
    );
  }

  return <MyView overview={overview.data}>{children}</MyView>;
}

function UpNext({ tasks }: { tasks: UpNextTask[] }) {
  const [error, setError] = useState('');
  const change = useChangeStatus();
  const move = (task: UpNextTask, status: TaskStatus) => {
    setError('');
    change.mutate({ task, status }, { onError: (e) => setError(changeErrorMessage(e)) });
  };

  return (
    <section aria-labelledby="upnext-title">
      <div className="panel-head">
        <div>
          <h2 id="upnext-title">Up next</h2>
          <p>Your open tasks, most urgent first</p>
        </div>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {tasks.length === 0 ? (
        <p className="muted">Nothing assigned to you is open. Nice work.</p>
      ) : (
        <ul className="rows upnext">
          {tasks.map((task) => {
            const starting = task.status === 'Pending';
            const verb = starting ? 'Start' : 'Complete';
            return (
              <li key={task.id}>
                <Marble of={task.isOverdue ? 'Overdue' : task.status} size={34} />
                <span className="row-text">
                  <Link to={`/tasks/${task.id}`}>{task.title}</Link>
                  <small className={task.isOverdue ? 'overdue' : undefined}>
                    {task.isOverdue
                      ? `Overdue, was due ${formatDueDate(task.dueDate)}`
                      : task.dueDate
                        ? `Due ${formatDueDate(task.dueDate)}`
                        : 'No due date'}
                  </small>
                </span>
                <PriorityChip priority={task.priority} />
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`${verb} “${task.title}”`}
                  disabled={change.isPending}
                  onClick={() => move(task, starting ? 'InProgress' : 'Completed')}
                >
                  {verb}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function MyView({ overview, children }: { overview: MyOverview; children: ReactNode }) {
  return (
    <>
      <div className="dash-grid">
        <div>
          <UpNext tasks={overview.upNext} />
          {children}
        </div>
        <section aria-labelledby="my-activity-title">
          <div className="panel-head">
            <div>
              <h2 id="my-activity-title">Recent activity</h2>
              <p>Changes to tasks you created or own</p>
            </div>
          </div>
          <ActivityFeed entries={overview.recentActivity} empty="No changes to your tasks yet." />
        </section>
      </div>
      <Figures
        title="My work"
        items={[
          {
            label: 'Assigned to me',
            value: overview.assignedToMeOpen,
            hint: 'Open tasks you own',
            to: '/tasks',
          },
          {
            label: 'Created by me',
            value: overview.createdByMeOpen,
            hint: 'Open tasks you made',
            to: '/tasks',
          },
          {
            label: 'Done in the last 7 days',
            value: overview.completedLast7Days,
            hint: 'Tasks assigned to you',
            to: '/tasks',
          },
        ]}
      />
    </>
  );
}
