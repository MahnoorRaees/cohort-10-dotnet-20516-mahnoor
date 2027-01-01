/** The Taskora mark: the bar and the tick together form a "T". The same shape is in public/favicon.svg. */
function Logo() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d="M16 19H48M19 36L30 47L36 19" />
    </svg>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand">
      <span className="brand-mark">
        <Logo />
      </span>
      <span className={compact ? 'brand-name compact' : 'brand-name'}>Taskora</span>
    </span>
  );
}
