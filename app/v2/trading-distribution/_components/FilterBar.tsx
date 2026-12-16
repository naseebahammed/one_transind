"use client";

import { useMemo, useState } from "react";
import { CHANNEL_LABELS, MONTH_NAMES, OP_LABELS, monthIndexOfMonth, yearOfMonth } from "../_lib/format";
import type { GlobalFilters, SalesData } from "../_lib/types";

interface FilterBarProps {
  sales: SalesData;
  filters: GlobalFilters;
  onChange: (next: GlobalFilters) => void;
  onReset: () => void;
}

interface DatePreset {
  id: string;
  label: string;
  from: number;
  to: number;
}

export function FilterBar({ sales, filters, onChange, onReset }: FilterBarProps) {
  const [showMore, setShowMore] = useState(false);
  const years = useMemo(() => sales.years.map(Number), [sales.years]);
  const months = sales.months;
  const nM = months.length;

  // Hide dimension options whose total net sales and returns are 0 across the dataset (single pass over k1).
  const nonZeroDims = useMemo(() => {
    const opNet = new Float64Array(sales.dims.op.length);
    const opRet = new Float64Array(sales.dims.op.length);
    const chNet = new Float64Array(sales.dims.ch.length);
    const chRet = new Float64Array(sales.dims.ch.length);
    const stNet = new Float64Array(sales.dims.st.length);
    const stRet = new Float64Array(sales.dims.st.length);
    const itNet = new Float64Array(sales.dims.it.length);
    const itRet = new Float64Array(sales.dims.it.length);
    const brNet = new Float64Array(sales.dims.brand.length);
    const brRet = new Float64Array(sales.dims.brand.length);

    for (const r of sales.k1) {
      const net = r[7];
      const ret = r[8];
      opNet[r[1]] += net;
      opRet[r[1]] += ret;
      chNet[r[2]] += net;
      chRet[r[2]] += ret;
      stNet[r[3]] += net;
      stRet[r[3]] += ret;
      itNet[r[4]] += net;
      itRet[r[4]] += ret;
      brNet[r[5]] += net;
      brRet[r[5]] += ret;
    }

    const collect = (net: Float64Array, ret: Float64Array) => {
      const keep = new Set<number>();
      for (let i = 0; i < net.length; i++) {
        if (Math.round(net[i]) !== 0 || Math.round(ret[i]) !== 0) keep.add(i);
      }
      return keep;
    };

    return {
      op: collect(opNet, opRet),
      ch: collect(chNet, chRet),
      st: collect(stNet, stRet),
      it: collect(itNet, itRet),
      brand: collect(brNet, brRet),
    };
  }, [sales.k1, sales.dims]);

  const defaultFrom = useMemo(() => {
    const latestYear = years[years.length - 1];
    const idx = latestYear ? months.findIndex((m) => m.startsWith(`${latestYear}-`)) : -1;
    return idx >= 0 ? idx : 0;
  }, [months, years]);

  const presets = useMemo<DatePreset[]>(() => {
    if (nM === 0) return [];
    const list: DatePreset[] = [];
    const latestYear = years[years.length - 1];
    const ytdFrom = months.findIndex((m) => m.startsWith(`${latestYear}-`));
    if (ytdFrom >= 0) {
      list.push({ id: `ytd-${latestYear}`, label: `${latestYear} YTD`, from: ytdFrom, to: nM - 1 });
    }
    if (nM >= 12) {
      list.push({ id: "last-12", label: "Last 12M", from: nM - 12, to: nM - 1 });
    }
    if (nM >= 3) {
      list.push({ id: "last-3", label: "Last 3M", from: nM - 3, to: nM - 1 });
    }
    for (let i = years.length - 2; i >= 0; i--) {
      const y = years[i];
      const f = months.findIndex((m) => m.startsWith(`${y}-`));
      let t = -1;
      for (let j = nM - 1; j >= 0; j--) {
        if (months[j].startsWith(`${y}-`)) {
          t = j;
          break;
        }
      }
      if (f >= 0 && t >= f) {
        list.push({ id: `yr-${y}`, label: String(y), from: f, to: t });
      }
    }
    list.push({ id: "all", label: "All period", from: 0, to: nM - 1 });
    return list;
  }, [months, nM, years]);

  function resolveMonthIndex(year: number, monthZeroIdx: number): number {
    const key = `${year}-${String(monthZeroIdx + 1).padStart(2, "0")}`;
    const idx = months.indexOf(key);
    if (idx >= 0) return idx;
    return key < months[0] ? 0 : nM - 1;
  }

  function updateBound(bound: "from" | "to", nextYear: number, nextMonth: number) {
    const idx = resolveMonthIndex(nextYear, nextMonth);
    const next = { ...filters, [bound]: idx };
    if (next.from > next.to) {
      if (bound === "from") next.to = next.from;
      else next.from = next.to;
    }
    onChange(next);
  }

  const fromYear = yearOfMonth(months, filters.from);
  const fromMonth = monthIndexOfMonth(months, filters.from);
  const toYear = yearOfMonth(months, filters.to);
  const toMonth = monthIndexOfMonth(months, filters.to);

  const activeChips: { key: keyof GlobalFilters; label: string }[] = [];
  if (filters.op >= 0) {
    const code = sales.dims.op[filters.op];
    activeChips.push({ key: "op", label: `OP: ${OP_LABELS[code] ?? code}` });
  }
  if (filters.ch >= 0) {
    const code = sales.dims.ch[filters.ch];
    activeChips.push({ key: "ch", label: `Channel: ${CHANNEL_LABELS[code] ?? code}` });
  }
  if (filters.st >= 0) {
    activeChips.push({ key: "st", label: `Sale type: ${sales.dims.st[filters.st]}` });
  }
  if (filters.it >= 0) {
    activeChips.push({ key: "it", label: `Item type: ${sales.dims.it[filters.it]}` });
  }
  if (filters.brand >= 0) {
    activeChips.push({ key: "brand", label: `Brand: ${sales.dims.brand[filters.brand]}` });
  }

  const isCustomRange = filters.from !== defaultFrom || filters.to !== nM - 1;
  const secondaryCount = (filters.st >= 0 ? 1 : 0) + (filters.it >= 0 ? 1 : 0) + (filters.brand >= 0 ? 1 : 0);
  const hasAnyFilter = activeChips.length > 0 || isCustomRange;

  return (
    <div className="bar">
      <div className="bar-row">
        <div className="bar-presets" role="group" aria-label="Quick date ranges">
          <span className="bar-section-label">Period</span>
          {presets.map((p) => {
            const active = filters.from === p.from && filters.to === p.to;
            return (
              <button
                key={p.id}
                type="button"
                className={`preset-btn ${active ? "on" : ""}`}
                onClick={() => onChange({ ...filters, from: p.from, to: p.to })}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <div className="bar-compact-selects">
          <label className={filters.op >= 0 ? "active" : undefined}>
            <span>OP</span>
            <select
              aria-label="OP type"
              value={filters.op}
              onChange={(e) => onChange({ ...filters, op: Number(e.target.value) })}
            >
              <option value={-1}>All operations</option>
              {sales.dims.op.map((v, i) =>
                nonZeroDims.op.has(i) || filters.op === i ? (
                  <option key={v} value={i}>
                    {OP_LABELS[v] ?? v}
                  </option>
                ) : null,
              )}
            </select>
          </label>

          <label className={filters.ch >= 0 ? "active" : undefined}>
            <span>Channel</span>
            <select
              aria-label="Channel"
              value={filters.ch}
              onChange={(e) => onChange({ ...filters, ch: Number(e.target.value) })}
            >
              <option value={-1}>All channels</option>
              {sales.dims.ch.map((v, i) =>
                nonZeroDims.ch.has(i) || filters.ch === i ? (
                  <option key={v} value={i}>
                    {CHANNEL_LABELS[v] ?? v}
                  </option>
                ) : null,
              )}
            </select>
          </label>

          <button
            type="button"
            className={`b ${showMore || secondaryCount > 0 ? "on" : ""}`}
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
          >
            {showMore ? "Hide filters" : "More filters"}
            {secondaryCount > 0 ? ` (${secondaryCount})` : ""}
          </button>

          {hasAnyFilter && (
            <button type="button" className="b" onClick={onReset}>
              Reset
            </button>
          )}
        </div>
      </div>

      {showMore && (
        <div className="bar-row" style={{ paddingTop: 4, borderTop: "1px solid var(--line)" }}>
          <div className="bar-range" aria-label="Custom month range">
            <select
              aria-label="From month"
              value={fromMonth}
              onChange={(e) => updateBound("from", fromYear, Number(e.target.value))}
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label="From year"
              value={fromYear}
              onChange={(e) => updateBound("from", Number(e.target.value), fromMonth)}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span className="arrow">→</span>
            <select
              aria-label="To month"
              value={toMonth}
              onChange={(e) => updateBound("to", toYear, Number(e.target.value))}
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label="To year"
              value={toYear}
              onChange={(e) => updateBound("to", Number(e.target.value), toMonth)}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="bar-compact-selects" style={{ marginLeft: 0 }}>
            <label className={filters.st >= 0 ? "active" : undefined}>
              <span>Sale type</span>
              <select
                value={filters.st}
                onChange={(e) => onChange({ ...filters, st: Number(e.target.value) })}
              >
                <option value={-1}>All sale types</option>
                {sales.dims.st.map((v, i) =>
                  nonZeroDims.st.has(i) || filters.st === i ? (
                    <option key={v} value={i}>
                      {v}
                    </option>
                  ) : null,
                )}
              </select>
            </label>

            <label className={filters.it >= 0 ? "active" : undefined}>
              <span>Item type</span>
              <select
                value={filters.it}
                onChange={(e) => onChange({ ...filters, it: Number(e.target.value) })}
              >
                <option value={-1}>All item types</option>
                {sales.dims.it.map((v, i) =>
                  nonZeroDims.it.has(i) || filters.it === i ? (
                    <option key={v} value={i}>
                      {v}
                    </option>
                  ) : null,
                )}
              </select>
            </label>

            <label className={filters.brand >= 0 ? "active" : undefined}>
              <span>Brand</span>
              <select
                value={filters.brand}
                onChange={(e) => onChange({ ...filters, brand: Number(e.target.value) })}
              >
                <option value={-1}>All brands</option>
                {sales.dims.brand.map((v, i) =>
                  nonZeroDims.brand.has(i) || filters.brand === i ? (
                    <option key={v} value={i}>
                      {v}
                    </option>
                  ) : null,
                )}
              </select>
            </label>
          </div>
        </div>
      )}

      {activeChips.length > 0 && (
        <div className="bar-active-chips">
          <span className="bar-section-label">Active</span>
          {activeChips.map((chip) => (
            <span key={chip.key} className="active-chip">
              {chip.label}
              <button
                type="button"
                aria-label={`Clear ${chip.label}`}
                onClick={() => onChange({ ...filters, [chip.key]: -1 })}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
