import type { DashboardStats } from '../api/types';

/** The marble run: where each marble sits, and how it gets to its next place. No drawing here. */

/** Waiting at the top, rolling down the track, done in the big bowl, late in the small one. */
export const KINDS = ['pend', 'prog', 'done', 'late'] as const;
export type Kind = (typeof KINDS)[number];
export type RunCounts = Pick<DashboardStats, 'pending' | 'inProgress' | 'completed' | 'overdue'>;

/** How many marbles each part has room for. Larger counts still show in full in the labels. */
export const CAPACITY: Record<Kind, number> = { pend: 9, prog: 13, done: 11, late: 6 };

/** Spreads the first marbles over the whole track instead of bunching them at one end. */
const FILL_ORDER = [6, 2, 10, 4, 8, 0, 12, 1, 11, 5, 7, 3, 9];

/** Distances along the track, in the units of the 3D model. */
const GATE = 15;
const TRACK_END = 55;
const waitingAt = (slot: number) => 13.6 - slot * 1.47;
const rollingAt = (slot: number) => 16.9 + slot * 2.88;

/** The filled slots of each part. */
export type Filled = Record<Kind, number[]>;

export interface Move {
  /** What the marble is when it sets off, and what it is when it arrives. */
  from: Kind;
  to: Kind;
  slot: number;
  /** roll: along the track. finish: along the track, then into the bowl. drop: from above. */
  how: 'roll' | 'finish' | 'drop';
  start: number;
  end: number;
  /** Not on the run before it sets off, so it stays out of sight until then. */
  fresh: boolean;
  delay: number;
  duration: number;
}

export interface Plan {
  filled: Filled;
  moves: Move[];
}

const range = (length: number) => Array.from({ length }, (_, i) => i);
const room = (kind: Kind, count: number) => Math.max(0, Math.min(CAPACITY[kind], Math.floor(count) || 0));
const rollTime = (distance: number) => Math.min(1900, 420 + Math.abs(distance) * 34);

function roll(from: Kind, to: Kind, slot: number, start: number, delay = 0): Move {
  const end = to === 'pend' ? waitingAt(slot) : rollingAt(slot);
  const fresh = start === 0 || start === GATE;
  return { from, to, slot, how: 'roll', start, end, fresh, delay, duration: rollTime(end - start) };
}

function drop(kind: Kind, slot: number, delay = 0): Move {
  return { from: kind, to: kind, slot, how: 'drop', start: 0, end: 0, fresh: true, delay, duration: 520 };
}

/** Every marble arriving for the first time. */
export function planArrival(counts: RunCounts): Plan {
  const rolling = FILL_ORDER.slice(0, room('prog', counts.inProgress));
  const filled: Filled = {
    pend: range(room('pend', counts.pending)),
    prog: rolling,
    done: range(room('done', counts.completed)),
    late: range(room('late', counts.overdue)),
  };
  // The one with the longest way to go sets off first, so no marble overtakes another.
  const farthestFirst = [...rolling].sort((a, b) => b - a);
  return {
    filled,
    moves: [
      ...filled.pend.map((slot) => roll('pend', 'pend', slot, 0, slot * 90)),
      ...farthestFirst.map((slot, i) => roll('prog', 'prog', slot, GATE, i * 110)),
      ...filled.done.map((slot) => drop('done', slot, 350 + slot * 75)),
      ...filled.late.map((slot) => drop('late', slot, 700 + slot * 90)),
    ],
  };
}

/** A free place behind every rolling marble, so a new one never passes through another. */
function placeBehind(rolling: number[]): number | undefined {
  const last = Math.min(CAPACITY.prog, ...rolling);
  return last > 0 ? Math.floor((last - 1) / 2) : undefined;
}

/** What has to move when the counts change: a started task leaves the queue, a finished one reaches the bowl. */
export function planChange(filled: Filled, before: RunCounts, after: RunCounts): Plan {
  const moves: Move[] = [];
  const started = Math.max(0, Math.min(before.pending - after.pending, CAPACITY.pend));
  const finished = Math.max(0, after.completed - before.completed);
  const left = Math.max(0, before.inProgress - after.inProgress);

  // Rolling: the marble closest to the bowl leaves first.
  const rolling = [...filled.prog].sort((a, b) => b - a);
  const arrivals = range(Math.min(left, finished)).flatMap((i) => {
    const slot = rolling.shift();
    if (slot === undefined) return [];
    const target = Math.min(before.completed + i, CAPACITY.done - 1);
    const start = rollingAt(slot);
    moves.push({
      from: 'prog',
      to: 'done',
      slot: target,
      how: 'finish',
      start,
      end: TRACK_END,
      fresh: false,
      delay: i * 260,
      duration: rollTime(TRACK_END - start) + 620,
    });
    return [target];
  });
  const wanted = room('prog', after.inProgress);
  while (rolling.length > wanted) rolling.shift();
  for (let i = 0; rolling.length < wanted; i++) {
    const behind = placeBehind(rolling);
    const slot = behind ?? FILL_ORDER.find((s) => !rolling.includes(s));
    if (slot === undefined) break;
    rolling.push(slot);
    const fromQueue = i < started && i < filled.pend.length;
    if (behind === undefined) moves.push(drop('prog', slot, i * 120));
    else
      moves.push(
        fromQueue
          ? roll('pend', 'prog', slot, waitingAt(i), i * 200)
          : roll('prog', 'prog', slot, GATE, i * 200),
      );
  }

  // Waiting: the queue moves up to the gate, and new marbles join at the back.
  const waiting = range(room('pend', after.pending));
  for (const slot of waiting) {
    const source = slot + started;
    if (source >= filled.pend.length) moves.push(roll('pend', 'pend', slot, 0, 120));
    else if (source !== slot) moves.push(roll('pend', 'pend', slot, waitingAt(source), 160));
  }

  // The bowls fill from the bottom up.
  const done = range(room('done', after.completed));
  const late = range(room('late', after.overdue));
  done
    .filter((slot) => slot >= filled.done.length && !arrivals.includes(slot))
    .forEach((slot, i) => moves.push(drop('done', slot, i * 75)));
  late
    .filter((slot) => slot >= filled.late.length)
    .forEach((slot, i) => moves.push(drop('late', slot, i * 90)));

  return { filled: { pend: waiting, prog: rolling, done, late }, moves };
}
