import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../../lib/motion';
import type { RunCounts } from '../../scene/marbles';
import { MarbleRun } from '../../scene/MarbleRun';

const START: RunCounts = { pending: 7, inProgress: 4, completed: 3, overdue: 1 };
const STEP_MS = 2600;
/** Finish one, start one, and so on until the queue is empty. */
const STEPS = START.pending * 2;

function countsAt(step: number): RunCounts {
  const finished = Math.ceil(step / 2);
  const started = Math.floor(step / 2);
  return {
    pending: START.pending - started,
    inProgress: START.inProgress + started - finished,
    completed: START.completed + finished,
    overdue: START.overdue,
  };
}

/** Decorative: tasks rolling through the marble run beside the sign-in form, over and over. */
export function Showcase() {
  const [{ round, step }, setClock] = useState({ round: 0, step: 0 });

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setClock((now) =>
        now.step >= STEPS ? { round: now.round + 1, step: 0 } : { ...now, step: now.step + 1 },
      );
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="showcase">
      <div className="showcase-copy">
        <h2>Watch the work roll to done</h2>
        <p>Each marble is a task. Start it and it rolls. Finish it and it lands in the bowl.</p>
      </div>
      <div className="showcase-run" key={round}>
        <MarbleRun counts={countsAt(step)} />
      </div>
    </div>
  );
}
