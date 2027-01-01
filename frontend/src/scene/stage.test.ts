import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPACITY, KINDS, planArrival, planChange, type Move } from './marbles';
import { onTrack, position, scene, Stage } from './stage';

const counts = { pending: 3, inProgress: 2, completed: 4, overdue: 1 };
const pictures = { track: {} as CanvasImageSource, marbles: {} as CanvasImageSource };

/** A canvas that counts what is drawn on it, and a clock the test moves by hand. */
function setUp() {
  const drawn: unknown[][] = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, name) =>
      name === 'drawImage'
        ? (...args: unknown[]) => drawn.push(args)
        : name === 'createRadialGradient'
          ? () => ({ addColorStop: () => undefined })
          : (target[String(name)] ?? (() => undefined)),
    set: (target, name, value) => {
      target[String(name)] = value;
      return true;
    },
  });
  const canvas = { width: 10, height: 7, getContext: () => context } as unknown as HTMLCanvasElement;
  let next: FrameRequestCallback | null = null;
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    next = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    next = null;
  });
  const wait = (ms: number) => {
    now += ms;
    drawn.length = 0;
    const callback = next;
    next = null;
    callback?.(now);
    return callback !== null;
  };
  return { stage: new Stage(canvas), canvas, drawn, wait };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the stage', () => {
  it('has a place for every marble the plan can ask for', () => {
    for (const kind of KINDS) expect(scene.slots[kind]).toHaveLength(CAPACITY[kind]);
  });

  it('ends every move exactly where the marble then rests', () => {
    const after = { ...counts, pending: 2, inProgress: 2, completed: 5 };
    const moves: Move[] = [
      ...planArrival(counts).moves,
      ...planChange(planArrival(counts).filled, counts, after).moves,
    ];
    for (const move of moves) {
      const end = position(move, 1);
      const place = scene.slots[move.to][move.slot];
      expect(Math.hypot(end.x - (place?.x ?? 0), end.y - (place?.y ?? 0))).toBeLessThan(6);
    }
  });

  it('keeps a marble on the track from one end to the other', () => {
    expect(onTrack(-5)).toEqual(onTrack(0));
    expect(onTrack(1e6)).toEqual(onTrack(scene.path.length - 1));
    expect(onTrack(10.5).x).toBeCloseTo((onTrack(10).x + onTrack(11).x) / 2, 5);
  });

  it('draws the track, the front, and a ball and a shadow per task', () => {
    const { stage, drawn } = setUp();
    stage.setCounts(counts, false);
    expect(drawn).toHaveLength(0);
    stage.setPictures(pictures);
    expect(drawn).toHaveLength(2 + 2 * 10);
  });

  it('waits for the pictures, plays the arrival once, and then stops', () => {
    const { stage, drawn, wait } = setUp();
    stage.setCounts(counts, true);
    expect(wait(0)).toBe(false);
    stage.setPictures(pictures);
    expect(wait(10)).toBe(true);
    expect(drawn.length).toBeLessThan(2 + 2 * 10);
    expect(wait(60_000)).toBe(true);
    expect(drawn).toHaveLength(2 + 2 * 10);
    expect(wait(16)).toBe(false);
  });

  it('follows the size of the page but not past the size of the pictures', () => {
    const { stage, canvas } = setUp();
    stage.resize(500, 2);
    expect([canvas.width, canvas.height]).toEqual([1000, Math.round((1000 * scene.h) / scene.w)]);
    stage.resize(3000, 2);
    expect(canvas.width).toBe(scene.w);
  });

  it('stops when the page goes away', () => {
    const { stage, wait } = setUp();
    stage.setPictures(pictures);
    stage.setCounts(counts, true);
    stage.destroy();
    expect(wait(16)).toBe(false);
  });
});
