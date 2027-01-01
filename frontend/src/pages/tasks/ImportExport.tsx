import { useState, type ChangeEvent } from 'react';
import { ApiError } from '../../api/client';
import { tasksApi } from '../../api/tasks';
import type { Category, TaskQuery } from '../../api/types';
import { Icon } from '../../components/Icon';
import { plural } from '../../lib/format';
import { earliestDueDate, formatDueDate } from '../../lib/tasks';
import { IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, planImport, type ImportPlan } from '../../lib/taskImport';
import { useRefreshTasks } from './useTaskMutations';

type Notice = { kind: 'ok' | 'error'; text: string };

function message(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}

/** Saves a downloaded file through a temporary link, then frees it. */
function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** "Export CSV" (the tasks the current filters show) and "Import CSV" (with a preview first). */
export function ImportExport({
  query,
  categories,
  onNotice,
}: {
  query: TaskQuery;
  categories: Category[];
  onNotice: (notice: Notice) => void;
}) {
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(false);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const file = await tasksApi.exportCsv(query);
      save(file.blob, file.fileName);
      onNotice(
        file.headers.get('X-Export-Truncated') === 'true'
          ? {
              kind: 'error',
              text: 'The export holds the first 5,000 tasks only. Narrow the filters to get the rest.',
            }
          : { kind: 'ok', text: `Exported ${file.fileName}.` },
      );
    } catch (error) {
      onNotice({ kind: 'error', text: message(error) });
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="transfer">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void exportCsv()}
          disabled={exporting}
        >
          <Icon name="download" /> {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-expanded={open}
          aria-controls="import-panel"
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name="upload" /> Import CSV
        </button>
      </div>
      {open ? (
        <ImportPanel
          categories={categories}
          onDone={(notice) => {
            onNotice(notice);
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function ImportPanel({
  categories,
  onDone,
  onCancel,
}: {
  categories: Category[];
  onDone: (notice: Notice) => void;
  onCancel: () => void;
}) {
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; failed: string[] } | null>(null);
  const refresh = useRefreshTasks();

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setPlan(null);
    setFileError(null);
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setFileError(`The file is larger than ${IMPORT_MAX_BYTES / 1024} KB.`);
      return;
    }
    setPlan(planImport(await file.text(), categories, earliestDueDate()));
  };

  const run = async () => {
    if (!plan) return;
    const failed: string[] = [];
    let done = 0;
    setProgress({ done, failed });
    // One at a time: the API checks every row again, and the order of the file is kept.
    for (const row of plan.rows) {
      try {
        await tasksApi.create(row.request);
        done++;
      } catch (error) {
        failed.push(`Line ${row.line}: ${message(error)}`);
      }
      setProgress({ done, failed: [...failed] });
    }
    await refresh();
    if (failed.length === 0) {
      onDone({ kind: 'ok', text: `Imported ${plural(done, 'task')}.` });
    }
  };

  const running = progress !== null && progress.done + progress.failed.length < (plan?.rows.length ?? 0);
  const finished = progress !== null && !running;

  return (
    <section id="import-panel" className="panel surface import-panel" aria-labelledby="import-title">
      <div className="panel-head">
        <div>
          <h2 id="import-title">Import tasks from a CSV file</h2>
          <p>
            Columns: <code>Title</code> (required), <code>Description</code>, <code>Priority</code>,{' '}
            <code>DueDate</code> (yyyy-mm-dd) and <code>Category</code>. An exported file works as it is. Up
            to {IMPORT_MAX_ROWS} tasks.
          </p>
        </div>
      </div>

      {!progress ? (
        <label className="file-pick">
          <span>Choose a .csv file</span>
          <input type="file" accept=".csv,text/csv" onChange={(event) => void choose(event)} />
        </label>
      ) : null}
      {fileError ? (
        <p className="form-error" role="alert">
          {fileError}
        </p>
      ) : null}

      {plan && !progress ? (
        <>
          <p className="import-summary">
            <b>{plural(plan.rows.length, 'task')}</b> ready to import
            {plan.problems.length ? (
              <>
                , <b className="late">{plural(plan.problems.length, 'line')}</b> with problems (left out)
              </>
            ) : null}
            .
          </p>
          {plan.problems.length ? (
            <ul className="import-problems">
              {plan.problems.slice(0, 20).map((problem) => (
                <li key={`${problem.line}-${problem.message}`}>
                  {problem.line > 0 ? `Line ${problem.line}: ` : ''}
                  {problem.message}
                </li>
              ))}
              {plan.problems.length > 20 ? <li>…and {plan.problems.length - 20} more.</li> : null}
            </ul>
          ) : null}
          {plan.rows.length ? (
            <ul className="import-preview">
              {plan.rows.slice(0, 5).map((row) => (
                <li key={row.line}>
                  <b>{row.request.title}</b>
                  <span>
                    {row.request.priority} ·{' '}
                    {row.request.dueDate ? formatDueDate(row.request.dueDate) : 'No due date'}
                    {row.categoryName ? ` · ${row.categoryName}` : ''}
                  </span>
                </li>
              ))}
              {plan.rows.length > 5 ? <li className="muted">…and {plan.rows.length - 5} more.</li> : null}
            </ul>
          ) : null}
        </>
      ) : null}

      {progress ? (
        <div aria-live="polite">
          <p className="import-summary">
            {running ? 'Importing… ' : 'Finished: '}
            {progress.done} of {plan?.rows.length ?? 0} added
            {progress.failed.length ? `, ${progress.failed.length} failed` : ''}.
          </p>
          {progress.failed.length ? (
            <ul className="import-problems" role="alert">
              {progress.failed.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="import-actions">
        {!progress ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!plan || plan.rows.length === 0}
            onClick={() => void run()}
          >
            Import {plan ? plural(plan.rows.length, 'task') : 'tasks'}
          </button>
        ) : null}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={running}>
          {finished ? 'Close' : 'Cancel'}
        </button>
      </div>
    </section>
  );
}
