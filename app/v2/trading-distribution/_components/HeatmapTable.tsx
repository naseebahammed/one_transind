"use client";

import { formatCompact } from "../_lib/format";

export interface HeatmapRow {
  label: string;
  values: number[];
}

export function HeatmapTable({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: string[];
  rows: HeatmapRow[];
}) {
  let maxAbs = 0;
  for (const r of rows) {
    for (const v of r.values) {
      maxAbs = Math.max(maxAbs, Math.abs(v || 0));
    }
  }

  return (
    <div className="tw">
      <table className="hm">
        <thead>
          <tr>
            <th className="l">{title}</th>
            {columns.map((col) => (
              <th key={col}>{col}</th>
            ))}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const total = r.values.reduce((acc, v) => acc + (v || 0), 0);
            return (
              <tr key={r.label}>
                <td className="l" title={r.label}>
                  {r.label}
                </td>
                {r.values.map((v, idx) => {
                  const alpha = maxAbs ? Math.min(0.55, (Math.abs(v || 0) / maxAbs) * 0.9) : 0;
                  return (
                    <td
                      key={idx}
                      style={{ background: alpha > 0 ? `rgba(47,95,208,${alpha})` : undefined }}
                    >
                      {v ? formatCompact(v) : ""}
                    </td>
                  );
                })}
                <td>
                  <b>{formatCompact(total)}</b>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
