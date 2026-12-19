import { describe, expect, it } from 'vitest';
import type { Category } from '../api/types';
import { IMPORT_MAX_ROWS, planImport } from './taskImport';

const categories: Category[] = [{ id: 3, name: 'Work', description: null }];
const today = '2026-12-23';

describe('planImport', () => {
  it('turns rows into create requests, finding columns by name in any order', () => {
    const plan = planImport(
      'Category,Priority,Title,DueDate,Description\r\nwork,high,Write report,2027-01-05,Monthly numbers\r\n,,Call Ali,,\r\n',
      categories,
      today,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.rows).toEqual([
      {
        line: 2,
        categoryName: 'Work',
        request: {
          title: 'Write report',
          description: 'Monthly numbers',
          priority: 'High',
          dueDate: '2027-01-05',
          categoryId: 3,
          assignedToUserId: null,
        },
      },
      {
        line: 3,
        categoryName: undefined,
        request: {
          title: 'Call Ali',
          description: null,
          priority: 'Medium',
          dueDate: null,
          categoryId: null,
          assignedToUserId: null,
        },
      },
    ]);
  });

  it('imports an exported file as it was, formula guard included', () => {
    const exported =
      '\uFEFFId,Title,Description,Status,Priority,DueDate,Category,AssignedTo,CreatedBy,CreatedAtUtc,CompletedAtUtc\r\n' +
      '7,"\'=Totals, Q1",,Pending,Low,2027-01-05,Work,Sara Ali,Sara Ali,2026-12-19T10:30:00Z,\r\n';
    const plan = planImport(exported, categories, today);
    expect(plan.problems).toEqual([]);
    expect(plan.rows[0]?.request).toMatchObject({ title: '=Totals, Q1', priority: 'Low', categoryId: 3 });
  });

  it('lists each bad line with the reason and keeps the good ones', () => {
    const plan = planImport(
      [
        'Title,Priority,DueDate,Category',
        'ok task,,,',
        'no,,,',
        'urgent one,urgent,,',
        'bad date,,05/01/2027,',
        'too late,,2026-12-01,',
        'wrong place,,,Home',
      ].join('\n'),
      categories,
      today,
    );
    expect(plan.rows.map((r) => r.request.title)).toEqual(['ok task']);
    expect(plan.problems).toEqual([
      { line: 3, message: 'Title must be 3 to 200 characters.' },
      { line: 4, message: 'Unknown priority "urgent" (use Low, Medium, High or Critical).' },
      { line: 5, message: 'Due date "05/01/2027" is not a yyyy-mm-dd date.' },
      { line: 6, message: 'Due date cannot be in the past.' },
      { line: 7, message: 'There is no category named "Home".' },
    ]);
  });

  it('needs a Title column, a header line, and at most the row limit', () => {
    expect(planImport('Name\r\nx', categories, today).problems[0]?.message).toMatch(/including Title/);
    expect(planImport('', categories, today).problems[0]?.message).toBe('The file is empty.');
    const big = ['Title', ...Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, i) => `Task ${i}`)].join('\n');
    expect(planImport(big, categories, today)).toEqual({
      rows: [],
      problems: [
        {
          line: 0,
          message: `A file can hold at most ${IMPORT_MAX_ROWS} tasks; this one has ${IMPORT_MAX_ROWS + 1}.`,
        },
      ],
    });
    expect(planImport('Title\r\n"broken', categories, today).problems[0]?.message).toMatch(/quoted field/);
  });

  it('rejects a description that is too long', () => {
    const plan = planImport(`Title,Description\r\nLong one,${'x'.repeat(2001)}`, categories, today);
    expect(plan.problems[0]?.message).toBe('Description must be at most 2000 characters.');
  });
});
