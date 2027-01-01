import { useState, type DragEvent } from 'react';
import { Link } from 'react-router';
import { TASK_STATUSES, type PagedResult, type Task, type TaskStatus } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { Marble } from '../../components/Marble';
import { PriorityChip } from '../../components/TaskChips';
import { formatDueDate, statusLabels } from '../../lib/tasks';

export interface BoardColumn {
  status: TaskStatus;
  result?: PagedResult<Task>;
  isPending: boolean;
  error: Error | null;
}

interface Props {
  columns: BoardColumn[];
  /** The task whose status change is on its way to the server, if any. */
  movingId: number | null;
  onMove: (task: Task, status: TaskStatus) => void;
}

const DRAG_TYPE = 'application/x-taskora-task';

export function TaskBoard({ columns, movingId, onMove }: Props) {
  const [dragging, setDragging] = useState<Task | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);

  const canDrop = (status: TaskStatus) => dragging !== null && dragging.status !== status;

  const onDrop = (event: DragEvent, status: TaskStatus) => {
    event.preventDefault();
    setOver(null);
    // Only a card dragged from this board counts; anything else dropped here is ignored.
    if (dragging && event.dataTransfer.types.includes(DRAG_TYPE) && dragging.status !== status) {
      onMove(dragging, status);
    }
    setDragging(null);
  };

  return (
    <div className="board" style={{ ['--cols' as string]: columns.length }}>
      {columns.map((column, i) => {
        const tasks = column.result?.items ?? [];
        const total = column.result?.totalCount ?? 0;
        const headingId = `col-${column.status}`;
        return (
          <section
            key={column.status}
            className={`board-col surface rise${over === column.status ? ' drop' : ''}`}
            style={{ ['--i' as string]: i + 1 }}
            aria-labelledby={headingId}
            onDragOver={(e) => {
              if (!canDrop(column.status)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setOver(column.status);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(e) => onDrop(e, column.status)}
          >
            <header className="board-head">
              <h2 id={headingId}>
                <Marble of={column.status} size={28} />
                {statusLabels[column.status]}
              </h2>
              <span className="count" aria-label={`${total} tasks`}>
                {total}
              </span>
            </header>

            {column.isPending ? (
              <div className="board-list" aria-busy="true">
                <div className="skeleton" style={{ height: 96 }} />
                <div className="skeleton" style={{ height: 96 }} />
              </div>
            ) : column.error ? (
              <p className="form-error" role="alert">
                {column.error.message}
              </p>
            ) : tasks.length === 0 ? (
              <p className="board-empty muted">No tasks here.</p>
            ) : (
              <ul className="board-list">
                {tasks.map((task) => (
                  <li
                    key={task.id}
                    className={`card${movingId === task.id ? ' moving' : ''}`}
                    draggable={task.permissions.canChangeStatus && movingId !== task.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG_TYPE, String(task.id));
                      e.dataTransfer.effectAllowed = 'move';
                      setDragging(task);
                    }}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver(null);
                    }}
                  >
                    <Link to={`/tasks/${task.id}`} className="card-title">
                      {task.title}
                    </Link>
                    <div className="card-meta">
                      <PriorityChip priority={task.priority} />
                      {task.category ? <span className="chip p-Low">{task.category.name}</span> : null}
                    </div>
                    <div className="card-foot">
                      <span className={task.isOverdue ? 'due overdue' : 'due'}>
                        {task.isOverdue ? 'Overdue · ' : ''}
                        {formatDueDate(task.dueDate)}
                      </span>
                      {task.assignedTo ? (
                        <span title={`Assigned to ${task.assignedTo.fullName}`}>
                          <Avatar id={task.assignedTo.id} name={task.assignedTo.fullName} size={26} />
                          <span className="sr-only">Assigned to {task.assignedTo.fullName}</span>
                        </span>
                      ) : null}
                    </div>
                    {task.permissions.canChangeStatus ? (
                      <label className="card-move">
                        <span className="sr-only">Move “{task.title}” to</span>
                        <select
                          className="input select"
                          value={task.status}
                          disabled={movingId === task.id}
                          onChange={(e) => onMove(task, e.target.value as TaskStatus)}
                        >
                          {TASK_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {statusLabels[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {total > tasks.length && !column.isPending ? (
              <p className="board-more muted">
                Showing {tasks.length} of {total}. Use the list view or the filters to see the rest.
              </p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
