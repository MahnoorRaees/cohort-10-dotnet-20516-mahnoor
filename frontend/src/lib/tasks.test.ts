import { describe, expect, it } from 'vitest';
import {
  earliestDueDate,
  formatDateTime,
  formatDueDate,
  isoDate,
  readFilters,
  toQuery,
  writeFilters,
} from './tasks';

describe('task filters', () => {
  it('reads known values and ignores anything malformed', () => {
    const filters = readFilters(
      new URLSearchParams(
        'status=InProgress&priority=Bogus&category=-3&assignee=7&page=abc&sort=Title&dir=asc',
      ),
    );
    expect(filters).toMatchObject({
      view: 'board',
      status: 'InProgress',
      priority: undefined,
      categoryId: undefined,
      assignedToUserId: 7,
      page: 1,
      sortBy: 'Title',
      sortDirection: 'Asc',
    });
  });

  it('caps the search length and the page number', () => {
    const filters = readFilters(new URLSearchParams(`q=${'a'.repeat(150)}&page=999999999`));
    expect(filters.search).toHaveLength(100);
    expect(filters.page).toBe(10_000);
  });

  it('writes only what differs from the defaults, and reads it back the same', () => {
    const filters = readFilters(new URLSearchParams('view=list&q=report&overdue=true&page=2'));
    const params = writeFilters(filters);
    expect(params.toString()).toBe('view=list&q=report&overdue=true&page=2');
    expect(readFilters(params)).toEqual(filters);
    expect(writeFilters(readFilters(new URLSearchParams())).toString()).toBe('');
  });

  it('asks the board for one column at a time and leaves the assignee out for regular users', () => {
    const filters = readFilters(new URLSearchParams('status=Pending&assignee=4&page=3'));
    expect(toQuery(filters, false, 'Completed')).toMatchObject({
      status: 'Completed',
      assignedToUserId: undefined,
      page: 1,
      pageSize: 100,
    });
    const list = readFilters(new URLSearchParams('view=list&status=Pending&assignee=4&page=3'));
    expect(toQuery(list, true)).toMatchObject({
      status: 'Pending',
      assignedToUserId: 4,
      page: 3,
      pageSize: 10,
    });
  });
});

describe('task dates', () => {
  it('never offers a due date the server would call past', () => {
    for (const instant of ['2026-12-16T21:00:00Z', '2026-12-16T02:00:00Z', '2026-12-16T12:00:00Z']) {
      const now = new Date(instant);
      const earliest = earliestDueDate(now);
      expect(earliest >= now.toISOString().slice(0, 10)).toBe(true);
      expect(earliest >= isoDate(now)).toBe(true);
    }
  });

  it('formats due dates as calendar dates, whatever the time zone', () => {
    expect(formatDueDate('2026-12-20T00:00:00')).toBe('20 Dec 2026');
    expect(formatDueDate(null)).toBe('No due date');
  });

  it('treats API timestamps without a zone as UTC', () => {
    expect(formatDateTime('2026-12-16T10:00:00')).toBe(formatDateTime('2026-12-16T10:00:00Z'));
    expect(formatDateTime('not a date')).toBe('');
    // A value that ends in an offset keeps it instead of being read as UTC.
    expect(formatDateTime('2026-12-16T10:00:00+05:00')).toBe(formatDateTime('2026-12-16T05:00:00Z'));
  });
});
