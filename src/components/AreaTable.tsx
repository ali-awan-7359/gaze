import { duration } from "@/lib/format";

export interface Row {
  id: string;
  label: string;
  ms: number;
  readers?: number;
}

export function AreaTable({ caption, rows, total, active, onActive }: {
  caption: string;
  rows: Row[];
  /** How many people read the page. Adds a column for how many of them saw each part. */
  total?: number;
  active?: string | null;
  onActive?: (id: string | null) => void;
}) {
  const max = Math.max(1, ...rows.map((r) => r.ms));
  return (
    <table className="bars">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Part of the page</th>
          <th scope="col" colSpan={2} className="num">Time spent</th>
          {total ? <th scope="col" className="num">Seen by</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-on={active === r.id ? "" : undefined} onPointerEnter={() => onActive?.(r.id)} onPointerLeave={() => onActive?.(null)}>
            <th scope="row">{r.label}</th>
            <td className="bar">{r.ms > 0 && <i style={{ width: `${(r.ms / max) * 100}%` }} />}</td>
            <td className="num">{duration(r.ms)}</td>
            {total ? <td className="num">{r.readers ?? 0} of {total}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
