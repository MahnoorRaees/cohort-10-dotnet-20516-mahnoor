import { initials } from '../lib/format';

const colors = ['#7a2a52', '#2f45a8', '#9a4a00', '#a30f22', '#6a4396', '#2b6a5c'];

export function Avatar({ id, name, size = 32 }: { id: number; name: string; size?: number }) {
  return (
    <span
      className="avatar"
      style={{ background: colors[id % colors.length], width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
