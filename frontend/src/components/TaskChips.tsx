import type { TaskPriority, TaskStatus } from '../api/types';
import { statusLabels } from '../lib/tasks';
import { Marble } from './Marble';

export function StatusChip({ status }: { status: TaskStatus }) {
  return (
    <span className="chip status">
      <Marble of={status} />
      {statusLabels[status]}
    </span>
  );
}

export function PriorityChip({ priority }: { priority: TaskPriority }) {
  return <span className={`chip p-${priority}`}>{priority}</span>;
}
