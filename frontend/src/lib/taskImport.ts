import type { Category, CreateTaskRequest, TaskPriority } from '../api/types';
import { TASK_PRIORITIES } from '../api/types';
import { parseCsv } from './csv';
import { DESCRIPTION_MAX, TITLE_MAX, TITLE_MIN } from './tasks';

/** Limits, so one file cannot flood the API or freeze the page. */
export const IMPORT_MAX_BYTES = 512 * 1024;
export const IMPORT_MAX_ROWS = 200;

export interface ImportRow {
  /** Line number in the file (the header is line 1), for messages. */
  line: number;
  request: CreateTaskRequest;
  categoryName?: string;
}

export interface ImportProblem {
  line: number;
  message: string;
}

export interface ImportPlan {
  rows: ImportRow[];
  problems: ImportProblem[];
}

/**
 * The export puts an apostrophe before a value that starts with = + - @ or a tab, so spreadsheets
 * show it as text. Taking it off again makes an exported file import as it was.
 */
function undoFormulaGuard(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

function column(header: string[], name: string): number {
  return header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
}

/**
 * Reads a CSV file into create requests. Columns are found by name, in any order: Title
 * (required), Description, Priority, DueDate (yyyy-mm-dd) and Category (an existing name). Other
 * columns, such as those an export adds, are ignored. Every row is checked with the same rules as
 * the task form; the API checks them again.
 */
export function planImport(text: string, categories: Category[], today: string): ImportPlan {
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (error) {
    return { rows: [], problems: [{ line: 0, message: (error as Error).message }] };
  }

  const [header, ...data] = table;
  if (!header) return { rows: [], problems: [{ line: 0, message: 'The file is empty.' }] };

  const at = {
    title: column(header, 'Title'),
    description: column(header, 'Description'),
    priority: column(header, 'Priority'),
    dueDate: column(header, 'DueDate'),
    category: column(header, 'Category'),
  };
  if (at.title < 0) {
    return {
      rows: [],
      problems: [{ line: 1, message: 'The first line must name the columns, including Title.' }],
    };
  }
  if (data.length > IMPORT_MAX_ROWS) {
    return {
      rows: [],
      problems: [
        {
          line: 0,
          message: `A file can hold at most ${IMPORT_MAX_ROWS} tasks; this one has ${data.length}.`,
        },
      ],
    };
  }

  const plan: ImportPlan = { rows: [], problems: [] };
  const read = (cells: string[], index: number) =>
    index < 0 ? '' : undoFormulaGuard((cells[index] ?? '').trim());

  data.forEach((cells, i) => {
    const line = i + 2;
    const title = read(cells, at.title);
    const description = read(cells, at.description);
    const priorityText = read(cells, at.priority);
    const dueDate = read(cells, at.dueDate);
    const categoryText = read(cells, at.category);

    const fail = (message: string) => plan.problems.push({ line, message });
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
      return fail(`Title must be ${TITLE_MIN} to ${TITLE_MAX} characters.`);
    }
    if (description.length > DESCRIPTION_MAX) {
      return fail(`Description must be at most ${DESCRIPTION_MAX} characters.`);
    }

    let priority: TaskPriority = 'Medium';
    if (priorityText) {
      const match = TASK_PRIORITIES.find((p) => p.toLowerCase() === priorityText.toLowerCase());
      if (!match) return fail(`Unknown priority "${priorityText}" (use Low, Medium, High or Critical).`);
      priority = match;
    }

    const due = dueDate.slice(0, 10);
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(due))
      return fail(`Due date "${dueDate}" is not a yyyy-mm-dd date.`);
    if (due && due < today) return fail('Due date cannot be in the past.');

    let categoryId: number | undefined;
    let categoryName: string | undefined;
    if (categoryText) {
      const category = categories.find((c) => c.name.toLowerCase() === categoryText.toLowerCase());
      if (!category) return fail(`There is no category named "${categoryText}".`);
      categoryId = category.id;
      categoryName = category.name;
    }

    plan.rows.push({
      line,
      categoryName,
      request: {
        title,
        description: description || null,
        priority,
        dueDate: due || null,
        categoryId: categoryId ?? null,
        // Left to the API: a user's task is theirs, an Admin's starts unassigned.
        assignedToUserId: null,
      },
    });
  });

  return plan;
}
