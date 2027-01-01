import { describe, expect, it } from 'vitest';
import { CAPACITY, KINDS, planArrival, planChange, type Filled, type RunCounts } from './marbles';

const counts = (pending: number, inProgress: number, completed: number, overdue = 0): RunCounts => ({
  pending,
  inProgress,
  completed,
  overdue,
});
const sizes = (filled: Filled) => KINDS.map((kind) => filled[kind].length);

describe('the marble run', () => {
  it('shows one marble for every task and brings each of them in', () => {
    const { filled, moves } = planArrival(counts(3, 2, 5, 1));
    expect(sizes(filled)).toEqual([3, 2, 5, 1]);
    expect(moves).toHaveLength(11);
    expect(moves.every((move) => move.fresh)).toBe(true);
  });

  it('stops at the room there is, and takes odd numbers in its stride', () => {
    expect(sizes(planArrival(counts(500, 500, 500, 500)).filled)).toEqual(KINDS.map((k) => CAPACITY[k]));
    expect(sizes(planArrival(counts(-4, Number.NaN, 0)).filled)).toEqual([0, 0, 0, 0]);
  });

  it('rolls a started task from the front of the queue onto the track', () => {
    const before = counts(3, 2, 0);
    const after = counts(2, 3, 0);
    const { filled, moves } = planChange(planArrival(before).filled, before, after);
    expect(sizes(filled)).toEqual([2, 3, 0, 0]);
    expect(moves.filter((move) => move.from === 'pend' && move.to === 'prog')).toHaveLength(1);
    // The two that still wait move up one place each.
    expect(moves.filter((move) => move.to === 'pend').map((move) => move.slot)).toEqual([0, 1]);
  });

  it('rolls a finished task into the bowl, starting with the one closest to it', () => {
    const before = counts(1, 3, 2);
    const start = planArrival(before).filled;
    const { filled, moves } = planChange(start, before, counts(1, 2, 3));
    expect(sizes(filled)).toEqual([1, 2, 3, 0]);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ how: 'finish', from: 'prog', to: 'done', slot: 2, fresh: false });
    expect(filled.prog).not.toContain(Math.max(...start.prog));
  });

  it('never puts two marbles in one place, whatever happens in a day', () => {
    let now = counts(7, 2, 1, 1);
    let { filled } = planArrival(now);
    const day = [
      counts(6, 3, 1, 1),
      counts(6, 2, 2, 0),
      counts(0, 8, 2, 0),
      counts(0, 9, 2, 3),
      counts(4, 0, 11, 6),
      counts(4, 13, 30, 9),
      counts(9, 12, 31, 2),
      counts(1, 1, 0, 0),
      counts(0, 0, 0, 0),
      counts(20, 20, 20, 20),
    ];
    for (const next of day) {
      const plan = planChange(filled, now, next);
      for (const kind of KINDS) {
        expect(new Set(plan.filled[kind]).size).toBe(plan.filled[kind].length);
        expect(plan.filled[kind].every((slot) => slot >= 0 && slot < CAPACITY[kind])).toBe(true);
      }
      expect(sizes(plan.filled)).toEqual(
        [next.pending, next.inProgress, next.completed, next.overdue].map((count, i) =>
          Math.min(count, Object.values(CAPACITY)[i] ?? 0),
        ),
      );
      const targets = plan.moves.map((move) => `${move.to}${move.slot}`);
      expect(new Set(targets).size).toBe(targets.length);
      ({ filled } = plan);
      now = next;
    }
  });
});
