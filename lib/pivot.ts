// Cross-tab of flat rows for the dashboard pivot tables: one line per row label, one column per column label, QAR totals in integer dirhams.
// Pure (no database, no React) so `node --test` can load it.
import { sumMoney } from "./money.ts";

export type Pivot = {
  columns: string[];
  lines: { label: string; cells: number[]; total: number }[]; // biggest absolute total first
  totals: number[]; // per column
  grandTotal: number;
};

/** `columnOrder` fixes the column sequence (e.g. measure names); otherwise columns are sorted by name. */
export function buildPivot<T>(rows: T[], rowLabel: (row: T) => string, columnLabel: (row: T) => string, value: (row: T) => number, columnOrder?: string[]): Pivot {
  const cells = new Map<string, Map<string, number[]>>();
  const columnSet = new Set<string>();
  for (const row of rows) {
    const [label, column] = [rowLabel(row), columnLabel(row)];
    columnSet.add(column);
    const line = cells.get(label) ?? new Map<string, number[]>();
    line.set(column, [...(line.get(column) ?? []), value(row)]);
    cells.set(label, line);
  }
  const columns = columnOrder ? columnOrder.filter((c) => columnSet.has(c)) : [...columnSet].sort((a, b) => a.localeCompare(b));
  const lines = [...cells].map(([label, line]) => {
    const row = columns.map((c) => sumMoney(line.get(c) ?? []));
    return { label, cells: row, total: sumMoney(row) };
  });
  lines.sort((a, b) => Math.abs(b.total) - Math.abs(a.total) || a.label.localeCompare(b.label));
  const totals = columns.map((_, i) => sumMoney(lines.map((l) => l.cells[i])));
  return { columns, lines, totals, grandTotal: sumMoney(totals) };
}
