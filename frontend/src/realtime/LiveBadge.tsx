import type { LiveStatus } from './useLiveUpdates';

const TEXT: Record<LiveStatus, { label: string; hint: string }> = {
  connecting: { label: 'Connecting', hint: 'Connecting to live updates…' },
  live: { label: 'Live', hint: 'Changes made by others appear here as they happen.' },
  reconnecting: { label: 'Reconnecting', hint: 'Connection lost. Reconnecting…' },
  offline: {
    label: 'Offline',
    hint: 'Live updates are paused and will resume by themselves. Your own changes still save.',
  },
};

/** A small status pill for the live-update connection. */
export function LiveBadge({ status }: { status: LiveStatus }) {
  const { label, hint } = TEXT[status];
  return (
    <span className={`live-badge live-${status}`} role="status" title={hint}>
      <span className="live-dot" aria-hidden="true" />
      <span className="live-label">{label}</span>
      <span className="sr-only">: {hint}</span>
    </span>
  );
}
