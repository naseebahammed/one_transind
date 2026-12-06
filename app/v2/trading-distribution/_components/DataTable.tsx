"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { formatNumber } from "../_lib/format";

const COLLATOR = new Intl.Collator();

export interface TableColumn<T> {
  header: string;
  left?: boolean;
  value: (row: T) => string | number;
  render?: (row: T) => ReactNode;
}

export type NumColBuilder<T> = (
  header: string,
  getter: (row: T) => number,
  formatter?: (val: number, row: T) => ReactNode,
) => TableColumn<T>;

export interface DataTableProps<T> {
  columns: TableColumn<NoInfer<T>>[] | ((n: NumColBuilder<NoInfer<T>>) => TableColumn<NoInfer<T>>[]);
  rows: T[];
  rowKey: (row: NoInfer<T>, index: number) => string;
  searchText?: (row: NoInfer<T>) => string;
  searchable?: boolean;
  defaultSortCol?: number;
  defaultSortDir?: 1 | -1;
  limit?: number;
  maxHeight?: string;
  footer?: string;
  onRowClick?: (row: NoInfer<T>) => void;
  isSelected?: (row: NoInfer<T>) => boolean;
}

export function DataTable<T>({
  columns: columnsProp,
  rows,
  rowKey,
  searchText,
  searchable = true,
  defaultSortCol = 0,
  defaultSortDir = -1,
  limit = 300,
  maxHeight,
  footer,
  onRowClick,
  isSelected,
}: DataTableProps<T>) {
  const columns = useMemo(
    () => (typeof columnsProp === "function" ? columnsProp((h, g, f) => numCol<T>(h, g, f)) : columnsProp),
    [columnsProp],
  );
  const [sortCol, setSortCol] = useState(defaultSortCol);
  const [sortDir, setSortDir] = useState<1 | -1>(defaultSortDir);
  const [query, setQuery] = useState("");

  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const searchTextRef = useRef(searchText);
  searchTextRef.current = searchText;

  const trimmedQuery = query.trim().toLowerCase();
  const activeCol = columns[sortCol] ?? columns[0];
  const activeColHeader = activeCol?.header ?? "";
  const columnCount = columns.length;

  const filteredAndSorted = useMemo(() => {
    const col = columnsRef.current[sortCol] ?? columnsRef.current[0];
    const searchFn = searchTextRef.current;
    const base =
      trimmedQuery && searchFn
        ? rows.filter((r) => searchFn(r).toLowerCase().includes(trimmedQuery))
        : rows;
    if (!col) return base === rows ? rows.slice() : base;

    const keyed = base.map((row) => ({ row, val: col.value(row) }));
    keyed.sort((a, b) => {
      const x = a.val;
      const y = b.val;
      const cmp =
        typeof x === "string" || typeof y === "string"
          ? COLLATOR.compare(String(x), String(y))
          : (Number.isFinite(x) ? Number(x) : -1e18) - (Number.isFinite(y) ? Number(y) : -1e18);
      return cmp * sortDir;
    });
    return keyed.map((entry) => entry.row);
  }, [rows, sortCol, sortDir, trimmedQuery, activeColHeader, columnCount]);

  const visible = filteredAndSorted.slice(0, limit);

  function handleSort(colIndex: number) {
    if (sortCol === colIndex) {
      setSortDir((d) => (d === -1 ? 1 : -1));
    } else {
      setSortCol(colIndex);
      setSortDir(-1);
    }
  }

  return (
    <div>
      {searchable && searchText && (
        <input
          className="srch"
          placeholder="Search…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div className="tw" style={maxHeight ? { maxHeight } : undefined}>
        <table>
          <thead>
            <tr>
              {columns.map((col, idx) => (
                <th
                  key={`${col.header}-${idx}`}
                  className={col.left ? "l" : undefined}
                  onClick={() => handleSort(idx)}
                >
                  {col.header}
                  {sortCol === idx ? (sortDir < 0 ? " ▼" : " ▲") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, ri) => {
              const selected = isSelected ? isSelected(row) : false;
              const cls = `${onRowClick ? "click" : ""} ${selected ? "sel" : ""}`.trim();
              return (
                <tr
                  key={rowKey(row, ri)}
                  className={cls || undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {columns.map((col, ci) => {
                    const raw = col.value(row);
                    return (
                      <td
                        key={ci}
                        className={col.left ? "l" : undefined}
                        title={col.left ? String(raw ?? "") : undefined}
                      >
                        {col.render ? col.render(row) : raw}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="note">
        {filteredAndSorted.length > limit
          ? `Showing top ${limit} of ${filteredAndSorted.length} rows — use search or sort. `
          : `${filteredAndSorted.length} rows. `}
        {footer ?? ""}
      </div>
    </div>
  );
}

export function numCol<T>(
  header: string,
  getter: (row: T) => number,
  formatter?: (val: number, row: T) => ReactNode,
): TableColumn<T> {
  return {
    header,
    value: getter,
    render: (row) => (formatter ? formatter(getter(row), row) : formatNumber(getter(row))),
  };
}
