import { CAPACITY, KINDS, planArrival, planChange, type Filled, type Kind, type Move } from './marbles';
import type { RunCounts } from './marbles';
import data from './scene.json';

/**
 * Draws the marble run on a canvas. The track and every marble in its place are pictures rendered from
 * one 3D scene, so they share the same light; only marbles that are moving are placed by the code here.
 */

/** x, y, width and height in the sheet, then where it goes in the scene, and how much smaller it is stored. */
type Sprite = [number, number, number, number, number, number, number];
interface Slot {
  x: number;
  y: number;
  r: number;
  /** Distance from the camera: the nearest marble is drawn last. */
  z: number;
  ball: Sprite;
  shadow: Sprite;
}
interface Scene {
  w: number;
  h: number;
  /** The parts of the track and the bowls that stand in front of a marble. */
  front: Sprite;
  free: Record<Kind, Sprite>;
  /** The middle of a marble and its radius, for every unit of distance along the track. */
  path: [number, number, number][];
  slots: Record<Kind, Slot[]>;
}
export interface Pictures {
  track: CanvasImageSource;
  marbles: CanvasImageSource;
}
interface Ball {
  x: number;
  y: number;
  r: number;
}

export const scene = data as unknown as Scene;
/** The free marble pictures leave a little air around the marble. */
const FREE_MARGIN = 1.25;

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where a marble is after rolling this far along the track. */
export function onTrack(distance: number): Ball {
  const last = scene.path.length - 1;
  const at = Math.max(0, Math.min(last, distance));
  const [x0, y0, r0] = scene.path[Math.floor(at)] ?? [0, 0, 0];
  const [x1, y1, r1] = scene.path[Math.min(last, Math.floor(at) + 1)] ?? [x0, y0, r0];
  const t = at % 1;
  return { x: mix(x0, x1, t), y: mix(y0, y1, t), r: mix(r0, r1, t) };
}

/** The part of a "finish" spent on the track; the rest is the fall into the bowl. */
const ROLL_SHARE = 0.62;

/** A moving marble at a moment of its move (0 to 1), and how far it has turned into what it becomes. */
export function position(move: Move, progress: number): Ball & { changed: number; rolling: boolean } {
  const target = scene.slots[move.to][move.slot] ?? { x: 0, y: 0, r: 0 };
  if (move.how === 'drop') {
    const fall = progress * progress;
    return { x: target.x, y: target.y - (1 - fall) * scene.h * 0.3, r: target.r, changed: 1, rolling: false };
  }
  if (move.how === 'roll') {
    const ball = onTrack(mix(move.start, move.end, ease(progress)));
    // The colour turns quickly: halfway between blue and orange lies a muddy green.
    const turned = Math.max(0, Math.min(1, (progress - 0.42) / 0.16));
    return { ...ball, changed: move.from === move.to ? 1 : turned, rolling: true };
  }
  if (progress < ROLL_SHARE) {
    const t = progress / ROLL_SHARE;
    return { ...onTrack(mix(move.start, move.end, t * t * 0.55 + t * 0.45)), changed: 0, rolling: true };
  }
  const edge = onTrack(move.end);
  const t = (progress - ROLL_SHARE) / (1 - ROLL_SHARE);
  // Off the end of the track, over the rim, and down.
  const lift = Math.sin(t * Math.PI) * edge.r * 1.6;
  return {
    x: mix(edge.x, target.x, t),
    y: mix(edge.y, target.y, t * t) - lift,
    r: mix(edge.r, target.r, t),
    changed: t,
    rolling: false,
  };
}

export class Stage {
  private readonly context: CanvasRenderingContext2D | null;
  private pictures: Pictures | null = null;
  private counts: RunCounts | null = null;
  private filled: Filled = { pend: [], prog: [], done: [], late: [] };
  private moves: Move[] = [];
  private startedAt = 0;
  private frame = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d');
  }

  setPictures(pictures: Pictures) {
    this.pictures = pictures;
    // Marbles that were waiting for the pictures set off now, not halfway through.
    if (this.moves.length && !this.frame) this.play();
    else this.draw();
  }

  setCounts(counts: RunCounts, animate: boolean) {
    const plan = this.counts ? planChange(this.filled, this.counts, counts) : planArrival(counts);
    this.counts = counts;
    this.filled = plan.filled;
    this.moves = animate ? plan.moves : [];
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (!this.pictures) return;
    if (this.moves.length) this.play();
    else this.draw();
  }

  /** Matches the canvas to its size on the page; sharper than the pictures themselves gains nothing. */
  resize(width: number, ratio: number) {
    const w = Math.round(Math.min(scene.w, width * Math.min(ratio, 3)));
    if (!w || this.canvas.width === w) return;
    this.canvas.width = w;
    this.canvas.height = Math.round((w * scene.h) / scene.w);
    this.draw();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private play() {
    this.startedAt = performance.now();
    const step = (now: number) => {
      const elapsed = now - this.startedAt;
      this.moves = this.moves.filter((move) => elapsed < move.delay + move.duration);
      this.draw(elapsed);
      this.frame = this.moves.length ? requestAnimationFrame(step) : 0;
    };
    this.frame = requestAnimationFrame(step);
  }

  private draw(elapsed = 0) {
    const { context: c, pictures } = this;
    if (!c || !pictures) return;
    const scale = this.canvas.width / scene.w;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, scene.w, scene.h);
    c.drawImage(pictures.track, 0, 0, scene.w, scene.h);

    const moving = new Set(this.moves.map((move) => `${move.to}${move.slot}`));
    const resting = KINDS.flatMap((kind) =>
      this.filled[kind]
        .filter((slot) => !moving.has(`${kind}${slot}`))
        .flatMap((slot) => {
          const place = scene.slots[kind][slot];
          return place ? [{ kind, place }] : [];
        }),
    );
    for (const { place } of resting) this.sprite(place.shadow);

    const falling: { z: number; paint: () => void }[] = [];
    for (const move of this.moves) {
      const progress = Math.max(0, (elapsed - move.delay) / move.duration);
      if (progress === 0 && move.fresh) continue;
      const ball = position(move, progress);
      const paint = () => this.free(move, ball);
      if (ball.rolling) {
        this.trackShadow(ball, mix(move.start, move.end, progress));
        paint();
      } else falling.push({ z: scene.slots[move.to][move.slot]?.z ?? 0, paint });
    }
    this.sprite(scene.front);

    const below: Slot[] = [];
    const balls = resting.map(({ kind, place }) => ({
      z: place.z,
      paint: () => {
        if (kind === 'done' || kind === 'late') {
          this.shade(below, place);
          below.push(place);
        }
        this.sprite(place.ball);
      },
    }));
    [...balls, ...falling].sort((a, b) => b.z - a.z).forEach((ball) => ball.paint());
  }

  private sprite([x, y, w, h, toX, toY, shrink]: Sprite, dx = 0, dy = 0) {
    if (!this.pictures) return;
    this.context?.drawImage(this.pictures.marbles, x, y, w, h, toX + dx, toY + dy, w * shrink, h * shrink);
  }

  /** A moving marble. One that changes colour on the way fades from one to the other. */
  private free(move: Move, { x, y, r, changed }: Ball & { changed: number }) {
    const { context: c, pictures } = this;
    if (!c || !pictures) return;
    const size = r * FREE_MARGIN;
    const paint = (kind: Kind, alpha: number) => {
      if (alpha <= 0) return;
      const [sx, sy, w, h] = scene.free[kind];
      c.globalAlpha = alpha;
      c.drawImage(pictures.marbles, sx, sy, w, h, x - size, y - size, size * 2, size * 2);
    };
    if (changed < 1) paint(move.from, 1);
    paint(move.to, changed);
    c.globalAlpha = 1;
  }

  /** On the track a moving marble borrows the shadow of the nearest place a marble can rest. */
  private trackShadow(ball: Ball, distance: number) {
    const kind: Kind = distance < 15 ? 'pend' : 'prog';
    const index = kind === 'pend' ? (13.6 - distance) / 1.47 : (distance - 16.9) / 2.88;
    const slot = Math.max(0, Math.min(CAPACITY[kind] - 1, Math.round(index)));
    const place = scene.slots[kind][slot];
    if (place) this.sprite(place.shadow, ball.x - place.x, ball.y - place.y);
  }

  /** The soft shadow a marble in a bowl leaves on the ones beneath it. */
  private shade(below: Slot[], { x, y, r }: Slot) {
    const c = this.context;
    if (!c || below.length === 0) return;
    c.save();
    c.beginPath();
    for (const other of below) {
      c.moveTo(other.x + other.r, other.y);
      c.arc(other.x, other.y, other.r, 0, Math.PI * 2);
    }
    c.clip();
    const [cx, cy] = [x + r * 0.22, y + r * 0.16];
    const glow = c.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 1.5);
    glow.addColorStop(0, 'rgba(74, 16, 48, 0.42)');
    glow.addColorStop(1, 'rgba(74, 16, 48, 0)');
    c.fillStyle = glow;
    c.fillRect(cx - r * 1.5, cy - r * 1.5, r * 3, r * 3);
    c.restore();
  }
}
