import { describe, expect, it } from 'vitest';
import type { Category } from '../api/types';
import { parseQuickAdd } from './quickAdd';

const categories: Category[] = [
  { id: 1, name: 'Work', description: null },
  { id: 2, name: 'Side Project', description: null },
];
// Wednesday 23 December 2026, local time.
const now = new Date(2026, 11, 23, 10, 0, 0);

describe('parseQuickAdd', () => {
  it('takes priority, category and date out of the title', () => {
    expect(parseQuickAdd('Send the report friday !high #Work', categories, now)).toEqual({
      title: 'Send the report',
      priority: 'High',
      dueDate: '2026-12-25',
      categoryId: 1,
      categoryName: 'Work',
      unknown: [],
    });
  });

  it('understands today, tomorrow, next week, in N days and ISO dates', () => {
    expect(parseQuickAdd('Call Ali today', [], now).dueDate).toBe('2026-12-23');
    expect(parseQuickAdd('Call Ali tomorrow', [], now).dueDate).toBe('2026-12-24');
    expect(parseQuickAdd('Plan next week', [], now)).toMatchObject({ title: 'Plan', dueDate: '2026-12-30' });
    expect(parseQuickAdd('Renew in 10 days', [], now)).toMatchObject({
      title: 'Renew',
      dueDate: '2027-01-02',
    });
    expect(parseQuickAdd('Pay rent due 2027-01-05', [], now)).toMatchObject({
      title: 'Pay rent',
      dueDate: '2027-01-05',
    });
  });

  it('picks the next weekday, never today', () => {
    expect(parseQuickAdd('Standup wednesday', [], now).dueDate).toBe('2026-12-30');
    expect(parseQuickAdd('Standup monday', [], now).dueDate).toBe('2026-12-28');
  });

  it('reads short weekday names only after "due" or "on", so ordinary words stay in the title', () => {
    expect(parseQuickAdd('Fix the sun icon', [], now)).toEqual({ title: 'Fix the sun icon', unknown: [] });
    expect(parseQuickAdd('Review on sat', [], now)).toMatchObject({ title: 'Review', dueDate: '2026-12-26' });
  });

  it('keeps words that only contain a keyword', () => {
    expect(parseQuickAdd("Prepare today's notes", [], now)).toEqual({
      title: "Prepare today's notes",
      unknown: [],
    });
    expect(parseQuickAdd('Fix 2027-02-30 bug', [], now).dueDate).toBeUndefined();
  });

  it('matches categories without case or spaces', () => {
    expect(parseQuickAdd('Ship it #side-project', categories, now)).toMatchObject({
      categoryId: 2,
      title: 'Ship it',
    });
    expect(parseQuickAdd('Ship it #SIDEPROJECT', categories, now).categoryName).toBe('Side Project');
  });

  it('reports what it did not understand and leaves it out', () => {
    expect(parseQuickAdd('Do it !urgent #Wrok', categories, now)).toEqual({
      title: 'Do it',
      unknown: ['!urgent', '#Wrok'],
    });
  });

  it('uses the first date and priority it finds; later ones stay in the title', () => {
    expect(parseQuickAdd('Move meeting tomorrow to friday !low !high', [], now)).toMatchObject({
      title: 'Move meeting to friday !high',
      dueDate: '2026-12-24',
      priority: 'Low',
    });
  });

  it('handles an empty line', () => {
    expect(parseQuickAdd('   ', categories, now)).toEqual({ title: '', unknown: [] });
  });
});
