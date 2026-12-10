"use client";

import { useMemo, useState } from "react";
import { buildPivot } from "@/lib/pivot";
import { formatNumber } from "../_lib/format";

export interface PivotDimension<T> {
  key: string;
  label: string;
  get: (row: T) => string;
}

export interface PivotMeasure<T> {
  key: string;
  label: string;
  get: (row: T) => number;
}

const MAX_LINES = 500;

/** A small pivot: the user picks what goes down the side, what goes across (or "all values"), and which value to add up. */
export function PivotTable<T>({
  rows,
  dimensions,
  measures,
  defaultRow,
  defaultColumn,
}: {
  rows: T[];
  dimensions: PivotDimension<T>[];
  measures: PivotMeasure<T>[];
  defaultRow: string;
  defaultColumn: string; // a dimension key, or "" for one column per measure
}) {
  const [rowKey, setRowKey] = useState(defaultRow);
  const [columnKey, setColumnKey] = useState(defaultColumn);
  const [measureKey, setMeasureKey] = useState(measures[0].key);

  const pivot = useMemo(() => {
    const rowDim = dimensions.find((d) => d.key === rowKey) ?? dimensions[0];
    const columnDim = dimensions.find((d) => d.key === columnKey);
    if (columnDim) {
      const measure = measures.find((m) => m.key === measureKey) ?? measures[0];
      return buildPivot(rows, rowDim.get, columnDim.get, measure.get);
    }
    const flat = rows.flatMap((row) => measures.map((measure) => ({ row, column: measure.label, value: measure.get(row) })));
    return buildPivot(flat, (x) => rowDim.get(x.row), (x) => x.column, (x) => x.value, measures.map((m) => m.label));
  }, [rows, dimensions, measures, rowKey, columnKey, measureKey]);

  const showTotals = Boolean(columnKey) || measures.length === 1; // adding sales to rebates would mean nothing
  const cell = (x: number) => (x < 0 ? <span className="neg">{formatNumber(x)}</span> : formatNumber(x));

  return (
    <div>
      <div className="ctl">
        <label>
          Rows
          <select
            value={rowKey}
            onChange={(e) => {
              setRowKey(e.target.value);
              if (e.target.value === columnKey) setColumnKey("");
            }}
          >
            {dimensions.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>
        </label>
        <label>
          Columns
          <select value={columnKey} onChange={(e) => setColumnKey(e.target.value)}>
            <option value="">{measures.length > 1 ? "All values" : "None"}</option>
            {dimensions.filter((d) => d.key !== rowKey).map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>
        </label>
        {columnKey && measures.length > 1 && (
          <label>
            Value
            <select value={measureKey} onChange={(e) => setMeasureKey(e.target.value)}>
              {measures.map((m) => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th className="l">{dimensions.find((d) => d.key === rowKey)?.label}</th>
              {pivot.columns.map((c) => <th key={c}>{c}</th>)}
              {showTotals && <th>Total</th>}
            </tr>
          </thead>
          <tbody>
            {pivot.lines.slice(0, MAX_LINES).map((line) => (
              <tr key={line.label}>
                <td className="l">{line.label}</td>
                {line.cells.map((x, i) => <td key={pivot.columns[i]}>{cell(x)}</td>)}
                {showTotals && <td><b>{cell(line.total)}</b></td>}
              </tr>
            ))}
            <tr>
              <td className="l"><b>Total</b></td>
              {pivot.totals.map((x, i) => <td key={pivot.columns[i]}><b>{cell(x)}</b></td>)}
              {showTotals && <td><b>{cell(pivot.grandTotal)}</b></td>}
            </tr>
          </tbody>
        </table>
      </div>
      {pivot.lines.length > MAX_LINES && <div className="note">Showing the {MAX_LINES} biggest of {formatNumber(pivot.lines.length)} lines.</div>}
    </div>
  );
}
