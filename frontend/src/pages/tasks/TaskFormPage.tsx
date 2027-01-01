import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { categoriesApi } from '../../api/categories';
import { tasksApi } from '../../api/tasks';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Category,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type User,
} from '../../api/types';
import { usersApi } from '../../api/users';
import { useAuth } from '../../auth/useAuth';
import { Icon } from '../../components/Icon';
import { TextField } from '../../components/TextField';
import { DESCRIPTION_MAX, TITLE_MAX, dueDateValue, earliestDueDate, statusLabels } from '../../lib/tasks';
import { NotFoundPage } from '../NotFoundPage';
import {
  parseTaskId,
  serverErrors,
  validateTask,
  valuesFrom,
  type Errors,
  type FormValues,
} from './taskForm';
import { changeErrorMessage, useRefreshTasks } from './useTaskMutations';
import './tasks.css';

export function NewTaskPage() {
  return <TaskFormLoader id={null} />;
}

export function EditTaskPage() {
  const id = parseTaskId(useParams().id);
  return id === null ? <NotFoundPage /> : <TaskFormLoader id={id} />;
}

function TaskFormLoader({ id }: { id: number | null }) {
  const { isAdmin } = useAuth();
  const task = useQuery({
    queryKey: ['task', id],
    queryFn: ({ signal }) => tasksApi.get(id ?? 0, signal),
    enabled: id !== null,
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => categoriesApi.list(signal),
  });
  const users = useQuery({
    queryKey: ['users'],
    queryFn: ({ signal }) => usersApi.list(signal),
    enabled: isAdmin,
  });

  const waiting = (id !== null && task.isPending) || categories.isPending || (isAdmin && users.isPending);
  if (waiting)
    return <div className="skeleton" style={{ height: 520 }} aria-busy="true" aria-label="Loading form" />;

  if (categories.isError || (isAdmin && users.isError)) {
    const failed = categories.isError ? categories : users;
    return (
      <div className="panel surface state" role="alert">
        <h2>We could not load the form options</h2>
        <p className="muted">{failed.error?.message}</p>
        <button type="button" className="btn" onClick={() => void failed.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  // A failed background refresh keeps the task already loaded, so unsaved input is never thrown away.
  if (id !== null && task.isError && !task.data) {
    if (task.error instanceof ApiError && task.error.status === 404) return <NotFoundPage />;
    return (
      <div className="panel surface state" role="alert">
        <h2>We could not load this task</h2>
        <p className="muted">{task.error.message}</p>
        <button type="button" className="btn" onClick={() => void task.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  const original = id === null ? null : (task.data ?? null);
  if (original && !original.permissions.canEdit) {
    return (
      <div className="panel surface state" role="alert">
        <h2>You cannot edit this task</h2>
        <p className="muted">Only the person who created it or an admin can edit it.</p>
        <Link to={`/tasks/${original.id}`} className="btn">
          Back to the task
        </Link>
      </div>
    );
  }

  return (
    <TaskForm
      key={original ? original.id : 'new'}
      original={original}
      categories={categories.data ?? []}
      users={isAdmin ? (users.data ?? []) : null}
    />
  );
}

interface FormProps {
  original: Task | null;
  categories: Category[];
  users: User[] | null;
}

function TaskForm({ original: loaded, categories, users }: FormProps) {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const refresh = useRefreshTasks();
  const selfId = user?.id ?? 0;
  // The version of the task the form started from. A save is only sent if the task is still that version.
  const [original, setOriginal] = useState<Task | null>(loaded);
  const [values, setValues] = useState<FormValues>(() => valuesFrom(loaded, selfId, isAdmin));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [conflict, setConflict] = useState(false);
  const today = earliestDueDate();

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const missingRevisionMessage =
    'This task cannot be saved safely right now because its version is missing. Reload the page and try again.';
  const conflictMessage =
    'Someone else changed this task while you were editing. Load the latest version, then make your changes again.';

  const loadLatest = async () => {
    if (!original) return;
    const latest = await queryClient.fetchQuery({
      queryKey: ['task', original.id],
      queryFn: ({ signal }) => tasksApi.get(original.id, signal),
      staleTime: 0,
    });
    setOriginal(latest);
    setValues(valuesFrom(latest, selfId, isAdmin));
    setErrors({});
    setFormError('');
    setConflict(false);
  };

  const save = useMutation({
    mutationFn: async () => {
      // Without a revision the API cannot refuse a stale save (for example a response from an older
      // API during a rollout), so the form does not send one rather than risk overwriting a change.
      if (original && !Number.isInteger(original.revision)) throw new ApiError(412, missingRevisionMessage);
      const body = {
        title: values.title.trim(),
        description: values.description.trim() || null,
        priority: values.priority,
        dueDate: values.dueDate || null,
        categoryId: values.categoryId ? Number(values.categoryId) : null,
        assignedToUserId: values.assigneeId ? Number(values.assigneeId) : null,
      };
      return original
        ? // The API refuses the save with 409 if the task changed after this version was opened.
          tasksApi.update(original.id, {
            ...body,
            status: values.status,
            expectedRevision: original.revision,
          })
        : tasksApi.create(body);
    },
    onSuccess: async (saved) => {
      await refresh(saved.id);
      void navigate(`/tasks/${saved.id}`, { replace: original !== null });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setErrors(serverErrors(error));
        setConflict(error.status === 409);
        setFormError(error.status === 409 ? conflictMessage : error.message);
        if (error.status === 404) void refresh(original?.id);
      } else {
        setFormError('Something went wrong. Please try again.');
      }
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    setFormError('');
    setConflict(false);
    const found = validateTask(values, original, today);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    save.mutate();
  };

  // An admin may pick anyone. A regular user may only pick themselves or nobody, as the API allows;
  // a task an admin assigned to someone else keeps that person as an option, so editing it does not reassign it.
  const assigneeOptions: { id: number; name: string }[] = users
    ? users.map((u) => ({ id: u.id, name: u.fullName }))
    : [
        { id: selfId, name: `${user?.fullName ?? 'Me'} (me)` },
        ...(original?.assignedTo && original.assignedTo.id !== selfId
          ? [{ id: original.assignedTo.id, name: original.assignedTo.fullName }]
          : []),
      ];
  const backTo = original ? `/tasks/${original.id}` : '/tasks';
  const descriptionLength = values.description.trim().length;

  return (
    <div className="task-form-page">
      <div className="pagehead">
        <div>
          <Link to={backTo} className="back-link">
            <Icon name="back" /> {original ? 'Back to the task' : 'All tasks'}
          </Link>
          <h1>{original ? 'Edit task' : 'New task'}</h1>
          <p>
            {original
              ? 'Change the details and save.'
              : 'Give it a clear title; everything else is optional.'}
          </p>
        </div>
      </div>

      <form
        className="panel surface task-form rise"
        onSubmit={onSubmit}
        noValidate
        style={{ ['--i' as string]: 1 }}
      >
        <TextField
          label="Title"
          placeholder="What needs to be done?"
          maxLength={TITLE_MAX}
          value={values.title}
          onChange={(e) => set('title', e.target.value)}
          error={errors.title}
          required
        />

        <div className="field">
          <label htmlFor="task-description">Description</label>
          <textarea
            id="task-description"
            className="input"
            maxLength={DESCRIPTION_MAX}
            placeholder="Add any details that help"
            value={values.description}
            onChange={(e) => set('description', e.target.value)}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby="task-description-count"
          />
          <span id="task-description-count" className="counter">
            {descriptionLength} / {DESCRIPTION_MAX}
          </span>
          {errors.description ? <p className="field-error">{errors.description}</p> : null}
        </div>

        <div className="form-row">
          {original ? (
            <SelectField
              label="Status"
              value={values.status}
              onChange={(v) => set('status', v as TaskStatus)}
              error={errors.status}
              options={TASK_STATUSES.map((s) => ({ value: s, label: statusLabels[s] }))}
            />
          ) : null}
          <SelectField
            label="Priority"
            value={values.priority}
            onChange={(v) => set('priority', v as TaskPriority)}
            error={errors.priority}
            options={TASK_PRIORITIES.map((p) => ({ value: p, label: p }))}
          />
          <TextField
            label="Due date"
            type="date"
            min={original && values.dueDate === dueDateValue(original.dueDate) ? undefined : today}
            value={values.dueDate}
            onChange={(e) => set('dueDate', e.target.value)}
            error={errors.dueDate}
          />
        </div>

        <div className="form-row">
          <SelectField
            label="Category"
            value={values.categoryId}
            onChange={(v) => set('categoryId', v)}
            error={errors.categoryId}
            options={[
              { value: '', label: 'No category' },
              ...categories.map((c) => ({ value: String(c.id), label: c.name })),
            ]}
          />
          <SelectField
            label="Assign to"
            value={values.assigneeId}
            onChange={(v) => set('assigneeId', v)}
            error={errors.assigneeId}
            options={[
              // A regular user's new task is always assigned to them by the API, so "Unassigned" is
              // only offered when it is what will actually be saved.
              ...(isAdmin || original ? [{ value: '', label: 'Unassigned' }] : []),
              ...assigneeOptions.map((o) => ({ value: String(o.id), label: o.name })),
            ]}
          />
        </div>

        {formError ? (
          <div className="form-error" role="alert">
            {formError}
            {conflict && original ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void loadLatest().catch((e: unknown) => setFormError(changeErrorMessage(e)))}
              >
                Load the latest version
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="actions">
          <Link to={backTo} className="btn">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : original ? 'Save changes' : 'Create task'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface SelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  error?: string;
}

function SelectField({ label, value, onChange, options, error }: SelectProps) {
  const id = `task-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="input select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error ? (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
