import type { ApiError } from '../../api/client';
import type { Task, TaskPriority, TaskStatus } from '../../api/types';
import { DESCRIPTION_MAX, TITLE_MAX, TITLE_MIN, dueDateValue } from '../../lib/tasks';

/** Route ids come from the address bar: only a plain positive number is ever sent to the API. */
const MAX_ID = 2_147_483_647; // the API's ids are 32-bit integers

export function parseTaskId(value: string | undefined): number | null {
  if (!value || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= MAX_ID ? id : null;
}

export interface FormValues {
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  categoryId: string;
  assigneeId: string;
}

export type Errors = Partial<Record<keyof FormValues, string>>;

export function valuesFrom(task: Task | null, selfId: number, isAdmin: boolean): FormValues {
  if (!task) {
    // A new task is assigned to its creator unless an admin picks someone else.
    return {
      title: '',
      description: '',
      status: 'Pending',
      priority: 'Medium',
      dueDate: '',
      categoryId: '',
      assigneeId: isAdmin ? '' : String(selfId),
    };
  }
  return {
    title: task.title,
    description: task.description ?? '',
    status: task.status,
    priority: task.priority,
    dueDate: dueDateValue(task.dueDate),
    categoryId: task.category ? String(task.category.id) : '',
    assigneeId: task.assignedTo ? String(task.assignedTo.id) : '',
  };
}

/** Mirrors the API's rules so mistakes show before a round trip; the API checks them again. */
export function validateTask(values: FormValues, original: Task | null, today: string): Errors {
  const errors: Errors = {};
  const title = values.title.trim().length;
  if (title === 0) errors.title = 'Enter a title.';
  else if (title < TITLE_MIN || title > TITLE_MAX)
    errors.title = `Title must be ${TITLE_MIN} to ${TITLE_MAX} characters.`;
  if (values.description.trim().length > DESCRIPTION_MAX)
    errors.description = `Description must be at most ${DESCRIPTION_MAX} characters.`;
  // The API only rejects a past date when it is being set; an old date left as it was is fine.
  const unchanged = original !== null && values.dueDate === dueDateValue(original.dueDate);
  if (values.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(values.dueDate)) errors.dueDate = 'Enter a valid date.';
  else if (values.dueDate && !unchanged && values.dueDate < today)
    errors.dueDate = 'Due date cannot be in the past.';
  return errors;
}

const fieldNames: (keyof FormValues)[] = ['title', 'description', 'status', 'priority', 'dueDate'];

export function serverErrors(error: ApiError): Errors {
  const errors: Errors = {};
  for (const name of fieldNames) {
    const message = error.fieldErrors[name]?.[0];
    if (message) errors[name] = message;
  }
  const category = error.fieldErrors.categoryId?.[0];
  if (category) errors.categoryId = category;
  const assignee = error.fieldErrors.assignedToUserId?.[0];
  if (assignee) errors.assigneeId = assignee;
  return errors;
}
