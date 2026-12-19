import type { Category, TaskPriority } from '../api/types';
import { TASK_PRIORITIES } from '../api/types';
import { isoDate } from './tasks';

/**
 * Smart quick-add: one line of text becomes a task.
 *
 *   "Send the report friday !high #Work"  →  title "Send the report", due next Friday,
 *                                             priority High, category Work
 *
 * Understood words, anywhere in the line (case does not matter):
 *   - priority: !low  !medium  !high  !critical
 *   - category: #Name (spaces in the name may be left out or written as - or _)
 *   - due date: today, tomorrow, a weekday (monday … sunday, the next one and never today; a
 *     short name such as "fri" only after "due" or "on"),
 *     "next week" (in 7 days), "in 3 days", or a date written 2027-01-05.
 *     An optional "due" or "on" just before the date is dropped too.
 * Everything else is the title. Nothing is sent until the user confirms.
 */
export interface QuickAddResult {
  title: string;
  priority?: TaskPriority;
  /** yyyy-mm-dd */
  dueDate?: string;
  categoryId?: number;
  categoryName?: string;
  /** Words that looked like a command but did not match, e.g. "#Wrok" or "!urgent". */
  unknown: string[];
}

const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** "fri" or "friday" → 5; anything else → -1. */
function weekdayIndex(word: string): number {
  return weekdays.findIndex((day) => word === day || word === day.slice(0, 3));
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
  return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day;
}

const squash = (name: string) => name.toLowerCase().replace(/[\s_-]+/g, '');

export function parseQuickAdd(text: string, categories: Category[], now: Date = new Date()): QuickAddResult {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const keep = words.map(() => true);
  const result: QuickAddResult = { title: '', unknown: [] };

  const setDate = (from: number, to: number, date: string) => {
    if (result.dueDate) return false;
    result.dueDate = date;
    // "due friday" / "on friday": the connecting word goes too.
    const before = words[from - 1]?.toLowerCase();
    const start = before === 'due' || before === 'on' ? from - 1 : from;
    for (let i = start; i <= to; i++) keep[i] = false;
    return true;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? '';
    const lower = word.toLowerCase();

    if (lower.startsWith('!') && lower.length > 1) {
      const name = lower.slice(1);
      const priority = TASK_PRIORITIES.find((p) => p.toLowerCase() === name);
      if (priority && !result.priority) {
        result.priority = priority;
        keep[i] = false;
      } else if (!priority) {
        result.unknown.push(word);
        keep[i] = false;
      }
      continue;
    }

    if (lower.startsWith('#') && lower.length > 1) {
      const category = categories.find((c) => squash(c.name) === squash(word.slice(1)));
      if (category && result.categoryId === undefined) {
        result.categoryId = category.id;
        result.categoryName = category.name;
        keep[i] = false;
      } else if (!category) {
        result.unknown.push(word);
        keep[i] = false;
      }
      continue;
    }

    if (lower === 'today') {
      setDate(i, i, isoDate(now));
    } else if (lower === 'tomorrow') {
      setDate(i, i, isoDate(addDays(now, 1)));
    } else if (lower === 'next' && words[i + 1]?.toLowerCase() === 'week') {
      if (setDate(i, i + 1, isoDate(addDays(now, 7)))) i++;
    } else if (
      lower === 'in' &&
      /^\d{1,3}$/.test(words[i + 1] ?? '') &&
      /^days?$/i.test(words[i + 2] ?? '')
    ) {
      if (setDate(i, i + 2, isoDate(addDays(now, Number(words[i + 1]))))) i += 2;
    } else if (validIsoDate(lower)) {
      setDate(i, i, lower);
    } else if (
      weekdayIndex(lower) >= 0 &&
      // "sun", "sat" and "mon" are also ordinary words: short names count only after "due" or "on".
      (weekdays.includes(lower) || ['due', 'on'].includes(words[i - 1]?.toLowerCase() ?? ''))
    ) {
      const ahead = (weekdayIndex(lower) - now.getDay() + 7) % 7 || 7;
      setDate(i, i, isoDate(addDays(now, ahead)));
    }
  }

  result.title = words.filter((_, i) => keep[i]).join(' ');
  return result;
}
