import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { categoriesApi, type SaveCategoryRequest } from '../../api/categories';
import { ApiError } from '../../api/client';
import type { Category } from '../../api/types';
import { Icon } from '../../components/Icon';
import { TextField } from '../../components/TextField';

/** Mirrors SaveCategoryRequest on the API: the name is checked after trimming. */
const NAME_MIN = 2;
const NAME_MAX = 100;
const DESCRIPTION_MAX = 500;

function validateName(name: string): string | undefined {
  const length = name.trim().length;
  if (length === 0) return 'Enter a name.';
  if (length < NAME_MIN || length > NAME_MAX) return `Name must be ${NAME_MIN} to ${NAME_MAX} characters.`;
  return undefined;
}

function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}

export function CategoriesPanel() {
  const queryClient = useQueryClient();
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => categoriesApi.list(signal),
  });
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [confirming, setConfirming] = useState<Category | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['categories'] }),
      // Task cards and the dashboard show category names.
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['task'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);

  const remove = useMutation({
    mutationFn: (category: Category) => categoriesApi.remove(category.id),
    onSuccess: (_data, category) => setMessage({ kind: 'ok', text: `“${category.name}” was deleted.` }),
    onError: (error) => setMessage({ kind: 'error', text: errorText(error) }),
    onSettled: () => {
      setConfirming(null);
      void refresh();
    },
  });

  const onSaved = (saved: Category, created: boolean) => {
    setMessage({ kind: 'ok', text: `“${saved.name}” was ${created ? 'added' : 'saved'}.` });
    void refresh();
  };

  return (
    <section className="panel surface rise" aria-labelledby="categories-title">
      <div className="panel-head">
        <div>
          <h2 id="categories-title">Categories</h2>
          <p>Everyone can pick these when creating a task. Names are unique, whatever the case.</p>
        </div>
        {editing !== 'new' ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setMessage(null);
              setEditing('new');
            }}
          >
            <Icon name="plus" /> New category
          </button>
        ) : null}
      </div>

      <div aria-live="polite" className="live">
        {message ? (
          <p
            className={message.kind === 'ok' ? 'notice' : 'form-error'}
            role={message.kind === 'error' ? 'alert' : undefined}
          >
            {message.text}
          </p>
        ) : null}
      </div>

      {editing === 'new' ? (
        <CategoryForm onClose={() => setEditing(null)} onSaved={(c) => onSaved(c, true)} />
      ) : null}

      {confirming ? (
        <div
          className="confirm-box"
          role="alertdialog"
          aria-labelledby="delete-cat-title"
          aria-describedby="delete-cat-text"
        >
          <h3 id="delete-cat-title">Delete “{confirming.name}”?</h3>
          <p id="delete-cat-text" className="muted">
            It will no longer be offered for new tasks. Tasks that use it now will show no category.
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setConfirming(null)} autoFocus>
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-primary btn-danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate(confirming)}
            >
              {remove.isPending ? 'Deleting…' : 'Delete category'}
            </button>
          </div>
        </div>
      ) : null}

      {/* A failed refresh keeps the list, and any form open in it, on screen. */}
      {categories.isRefetchError ? (
        <div className="form-error" role="alert">
          The list could not be refreshed.{' '}
          <button type="button" className="btn btn-sm" onClick={() => void categories.refetch()}>
            Try again
          </button>
        </div>
      ) : null}

      {categories.isPending ? (
        <div className="skeleton" style={{ height: 200 }} aria-busy="true" aria-label="Loading categories" />
      ) : categories.isLoadingError ? (
        <div className="state" role="alert">
          <p className="form-error">{categories.error.message}</p>
          <button type="button" className="btn" onClick={() => void categories.refetch()}>
            Try again
          </button>
        </div>
      ) : categories.data.length === 0 ? (
        <p className="muted">No categories yet. Add one so tasks can be grouped.</p>
      ) : (
        <ul className="category-list">
          {categories.data.map((c) =>
            editing === c.id ? (
              <li key={c.id}>
                <CategoryForm
                  category={c}
                  onClose={() => setEditing(null)}
                  onSaved={(saved) => onSaved(saved, false)}
                />
              </li>
            ) : (
              <li key={c.id}>
                <div className="user-text">
                  <b>{c.name}</b>
                  <span className="muted">{c.description ?? 'No description'}</span>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Edit ${c.name}`}
                    onClick={() => {
                      setMessage(null);
                      setEditing(c.id);
                    }}
                  >
                    <Icon name="edit" /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    aria-label={`Delete ${c.name}`}
                    onClick={() => {
                      setMessage(null);
                      setConfirming(c);
                    }}
                  >
                    <Icon name="trash" /> Delete
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

interface FormProps {
  category?: Category;
  /** Cancelled, or saved while this form was still open. */
  onClose: () => void;
  /** Saved, even if this form was closed in the meantime. */
  onSaved: (category: Category) => void;
}

function CategoryForm({ category, onClose, onSaved }: FormProps) {
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [errors, setErrors] = useState<{ name?: string; description?: string }>({});
  const [formError, setFormError] = useState('');

  const save = useMutation({
    mutationFn: (request: SaveCategoryRequest) =>
      category ? categoriesApi.update(category.id, request) : categoriesApi.create(request),
    onSuccess: onSaved,
    onError: (error) => {
      if (error instanceof ApiError) {
        setErrors({ name: error.fieldErrors.name?.[0], description: error.fieldErrors.description?.[0] });
        // A duplicate name (409) belongs next to the name field.
        if (error.status === 409) setErrors({ name: error.message });
        else setFormError(error.message);
      } else setFormError('Something went wrong. Please try again.');
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    setFormError('');
    const found = {
      name: validateName(name),
      description:
        description.trim().length > DESCRIPTION_MAX
          ? `Description must be at most ${DESCRIPTION_MAX} characters.`
          : undefined,
    };
    setErrors(found);
    if (!found.name && !found.description)
      // This callback is skipped once the form is gone, so a slow save never closes a newer form.
      save.mutate({ name: name.trim(), description: description.trim() || null }, { onSuccess: onClose });
  };

  return (
    <form
      className="category-form"
      onSubmit={onSubmit}
      noValidate
      aria-label={category ? `Edit ${category.name}` : 'New category'}
    >
      <TextField
        label="Name"
        maxLength={NAME_MAX}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
        autoFocus
      />
      <TextField
        label="Description (optional)"
        maxLength={DESCRIPTION_MAX}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        error={errors.description}
      />
      {formError ? (
        <p className="form-error" role="alert">
          {formError}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : category ? 'Save category' : 'Add category'}
        </button>
      </div>
    </form>
  );
}
