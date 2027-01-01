import { useMutation } from '@tanstack/react-query';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { tasksApi } from '../../api/tasks';
import type { Category, Task } from '../../api/types';
import { Icon } from '../../components/Icon';
import { parseQuickAdd } from '../../lib/quickAdd';
import { earliestDueDate, formatDueDate, TITLE_MAX, TITLE_MIN } from '../../lib/tasks';
import { useRefreshTasks } from './useTaskMutations';

/**
 * One line, one task: "Send the report friday !high #Work". The preview under the field shows what
 * was understood before anything is saved.
 */
export function QuickAdd({
  categories,
  onCreated,
}: {
  categories: Category[];
  onCreated: (task: Task) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const hintId = useId();
  const refresh = useRefreshTasks();
  const parsed = useMemo(() => parseQuickAdd(text, categories), [text, categories]);

  const create = useMutation({
    mutationFn: () =>
      tasksApi.create({
        title: parsed.title,
        description: null,
        priority: parsed.priority ?? 'Medium',
        dueDate: parsed.dueDate ?? null,
        categoryId: parsed.categoryId ?? null,
        assignedToUserId: null,
      }),
    onSuccess: (task) => {
      setText('');
      onCreated(task);
      void refresh();
    },
    onError: (failure) =>
      setError(failure instanceof ApiError ? failure.message : 'Something went wrong. Please try again.'),
  });

  const problem = (() => {
    if (!text.trim()) return null;
    if (parsed.title.length < TITLE_MIN) return `Add a title of at least ${TITLE_MIN} characters.`;
    if (parsed.title.length > TITLE_MAX) return `The title can be at most ${TITLE_MAX} characters.`;
    if (parsed.dueDate && parsed.dueDate < earliestDueDate()) return 'The due date cannot be in the past.';
    return null;
  })();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || problem || create.isPending) return;
    setError(null);
    create.mutate();
  };

  return (
    <form className="quick-add surface rise" onSubmit={submit} aria-label="Quick add a task">
      <div className="quick-row">
        <Icon name="plus" />
        <input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          placeholder="Quick add: Send the report friday !high #Work"
          aria-label="Quick add a task"
          aria-describedby={hintId}
          maxLength={TITLE_MAX + 100}
          autoComplete="off"
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={!text.trim() || !!problem || create.isPending}
        >
          {create.isPending ? 'Adding…' : 'Add'}
        </button>
      </div>
      <div id={hintId} className="quick-preview" aria-live="polite">
        {!text.trim() ? (
          <span className="muted">
            Type a task. Add <code>!high</code>, <code>#Category</code>, or a date such as{' '}
            <code>tomorrow</code>, <code>friday</code> or <code>2027-01-05</code>.
          </span>
        ) : (
          <>
            <span className="qa-chip">
              <b>Title</b> {parsed.title || '—'}
            </span>
            <span className="qa-chip">
              <b>Due</b> {parsed.dueDate ? formatDueDate(parsed.dueDate) : 'No date'}
            </span>
            <span className="qa-chip">
              <b>Priority</b> {parsed.priority ?? 'Medium'}
            </span>
            {parsed.categoryName ? (
              <span className="qa-chip">
                <b>Category</b> {parsed.categoryName}
              </span>
            ) : null}
            {parsed.unknown.length ? (
              <span className="qa-chip warn">Not understood (left out): {parsed.unknown.join(' ')}</span>
            ) : null}
          </>
        )}
      </div>
      {problem || error ? (
        <p className="form-error" role="alert">
          {error ?? problem}
        </p>
      ) : null}
    </form>
  );
}
