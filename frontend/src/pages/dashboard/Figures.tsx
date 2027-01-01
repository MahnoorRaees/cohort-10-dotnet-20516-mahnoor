import { Link } from 'react-router';

interface Figure {
  label: string;
  value: number;
  hint: string;
  to: string;
  alert?: boolean;
}

/** A row of large numbers under one heading. Each one opens what it counts. */
export function Figures({ title, items }: { title: string; items: Figure[] }) {
  return (
    <section className="figure-row">
      <h2>{title}</h2>
      <div>
        {items.map((item) => (
          <Link key={item.label} to={item.to} className="figure" aria-label={`${item.label}: ${item.value}`}>
            <b className={item.alert ? 'overdue' : undefined}>{item.value}</b>
            <span>{item.label}</span>
            <small>{item.hint}</small>
          </Link>
        ))}
      </div>
    </section>
  );
}
