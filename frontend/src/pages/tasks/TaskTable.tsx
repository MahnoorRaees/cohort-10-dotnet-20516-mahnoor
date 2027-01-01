import { Link } from 'react-router';
import type { PagedResult, Task } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { PriorityChip, StatusChip } from '../../components/TaskChips';
import { formatDueDate } from '../../lib/tasks';

interface Props {
  result: PagedResult<Task>;
  onPage: (page: number) => void;
}

export function TaskTable({ result, onPage }: Props) {
  const first = (result.page - 1) * result.pageSize + 1;
  const last = first + result.items.length - 1;
  return (
    <section className="panel surface rise task-table-wrap" aria-label="Tasks">
      <div className="table-scroll">
        <table className="task-table">
          <thead>
            <tr>
              <th scope="col">Task</th>
              <th scope="col">Status</th>
              <th scope="col">Priority</th>
              <th scope="col">Due</th>
              <th scope="col">Assignee</th>
            </tr>
          </thead>
          <tbody>
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={5} className="muted">
                  This page is empty now.{' '}
                  <button type="button" className="btn btn-sm" onClick={() => onPage(1)}>
                    Go to the first page
                  </button>
                </td>
              </tr>
            ) : null}
            {result.items.map((task) => (
              <tr key={task.id}>
                <td>
                  <Link to={`/tasks/${task.id}`} className="row-title">
                    {task.title}
                  </Link>
                  {task.category ? <span className="row-sub">{task.category.name}</span> : null}
                </td>
                <td>
                  <StatusChip status={task.status} />
                </td>
                <td>
                  <PriorityChip priority={task.priority} />
                </td>
                <td className={task.isOverdue ? 'due overdue' : 'due'}>
                  {formatDueDate(task.dueDate)}
                  {task.isOverdue ? <span className="row-sub">Overdue</span> : null}
                </td>
                <td>
                  {task.assignedTo ? (
                    <span className="person">
                      <Avatar id={task.assignedTo.id} name={task.assignedTo.fullName} size={26} />
                      {task.assignedTo.fullName}
                    </span>
                  ) : (
                    <span className="muted">Unassigned</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav className="pager" aria-label="Pages">
        <span className="muted">
          {result.items.length ? `${first}–${last} of ${result.totalCount}` : `${result.totalCount} tasks`}
        </span>
        <div className="grow" />
        <div className="pager-buttons">
          <button
            type="button"
            className="btn btn-sm"
            disabled={!result.hasPreviousPage}
            onClick={() => onPage(result.page - 1)}
          >
            <Icon name="prev" /> Previous
          </button>
          <span aria-current="page">
            Page {result.page} of {Math.max(1, result.totalPages)}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!result.hasNextPage}
            onClick={() => onPage(result.page + 1)}
          >
            Next <Icon name="next" />
          </button>
        </div>
      </nav>
    </section>
  );
}
