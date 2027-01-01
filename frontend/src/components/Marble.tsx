import type { TaskStatus } from '../api/types';
import './marble.css';

export type MarbleColour = TaskStatus | 'Overdue';

/** A small marble in the colour of a status. Always next to the words, so it carries no text of its own. */
export function Marble({ of, size }: { of: MarbleColour; size?: number }) {
  return (
    <i
      className={`marble marble-${of}`}
      style={size ? { width: size, height: size } : undefined}
      aria-hidden="true"
    />
  );
}
