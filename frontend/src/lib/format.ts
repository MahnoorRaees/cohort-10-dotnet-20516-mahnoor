export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  // Array.from splits by character, not UTF-16 unit, so letters outside the BMP stay whole.
  const firstChar = (part: string | undefined) => (part ? (Array.from(part)[0] ?? '') : '');
  const first = firstChar(parts[0]) || '?';
  const last = parts.length > 1 ? firstChar(parts[parts.length - 1]) : '';
  return (first + last).toUpperCase();
}
