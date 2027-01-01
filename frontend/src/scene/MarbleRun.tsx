import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../lib/motion';
import { useColorScheme } from '../theme/useColorScheme';
import marblesDark from './marbles-dark.webp';
import marblesLight from './marbles-light.webp';
import type { RunCounts } from './marbles';
import { Stage, type Pictures } from './stage';
import trackDark from './track-dark.webp';
import trackLight from './track-light.webp';
import './scene.css';

const sources = {
  light: [trackLight, marblesLight],
  dark: [trackDark, marblesDark],
} as const;

type Scheme = keyof typeof sources;
const loaded = new Map<Scheme, Promise<Pictures>>();

async function picture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** Each theme's pictures load once, when that theme is first shown. */
function pictures(scheme: Scheme): Promise<Pictures> {
  const known = loaded.get(scheme);
  if (known) return known;
  const loading = Promise.all(sources[scheme].map(picture)).then(([track, marbles]) => {
    if (!track || !marbles) throw new Error('A picture is missing.');
    return { track, marbles };
  });
  loaded.set(scheme, loading);
  // Try again next time instead of remembering a failure.
  loading.catch(() => loaded.delete(scheme));
  return loading;
}

/**
 * The marble run. Every marble is a task, and when the counts change the marbles roll to their new places.
 * It repeats numbers that are also on the page as text, so it is hidden from screen readers.
 */
export function MarbleRun({ counts }: { counts: RunCounts | undefined }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const scheme = useColorScheme();

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const current = new Stage(element);
    stage.current = current;
    const fit = () => current.resize(element.clientWidth, window.devicePixelRatio || 1);
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      current.destroy();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    let wanted = true;
    pictures(scheme).then(
      (images) => {
        if (wanted) stage.current?.setPictures(images);
      },
      () => {
        // Without the picture the page still has every number and link.
      },
    );
    return () => {
      wanted = false;
    };
  }, [scheme]);

  const { pending, inProgress, completed, overdue } = counts ?? {};
  useEffect(() => {
    if (pending === undefined || inProgress === undefined || completed === undefined || overdue === undefined)
      return;
    stage.current?.setCounts({ pending, inProgress, completed, overdue }, !prefersReducedMotion());
  }, [pending, inProgress, completed, overdue]);

  return (
    <div aria-hidden="true">
      <canvas ref={canvas} className="run-canvas" width={10} height={7} />
    </div>
  );
}
