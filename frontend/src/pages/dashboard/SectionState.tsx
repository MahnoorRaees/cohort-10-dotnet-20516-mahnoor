import type { UseQueryResult } from '@tanstack/react-query';

/** Loading and error states for a dashboard section, so a failure there never hides the rest. */
export function SectionState({ query, label }: { query: UseQueryResult<unknown>; label: string }) {
  if (query.isError) {
    return (
      <div className="panel glass state section-gap" role="alert">
        <h2>We could not load {label}</h2>
        <p className="muted">{query.error.message}</p>
        <button type="button" className="btn" onClick={() => void query.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="dash-grid" aria-busy="true" aria-label={`Loading ${label}`}>
      <div className="skeleton" style={{ height: 220 }} />
      <div className="skeleton" style={{ height: 220 }} />
    </div>
  );
}
