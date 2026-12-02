"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CHANNEL_LABELS,
  MONTH_NAMES,
  OP_LABELS,
  type SalesAgg,
  addAgg,
  formatCompact,
  formatDmy,
  formatNumber,
  formatPercent,
  grossMarginPct,
  monthIndexOfMonth,
  monthLabel,
  returnPct,
  returnValue,
  sumAggMap,
  yearColor,
  yearOfMonth,
  zeroAgg,
} from "../../_lib/format";
import type { CurrentMonthSummary, GlobalFilters, SalesData } from "../../_lib/types";
import { ChartCanvas } from "../ChartCanvas";
import { DataTable, numCol, type TableColumn } from "../DataTable";
import { HeatmapTable } from "../HeatmapTable";
import { KpiGrid, SignedPercent } from "../KpiGrid";

function useSalesHelpers(sales: SalesData, filters: GlobalFilters) {
  return useMemo(() => {
    const months = sales.months;
    const nM = months.length;
    const years = sales.years.map(Number);
    const partialSet = new Set(sales.partial ?? []);
    const qtyMonths = new Set(sales.qtyMonths);
    const retMonths = new Set(sales.retMonths);
    const prevIdx = months.map((m) => months.indexOf(`${Number(m.slice(0, 4)) - 1}${m.slice(4)}`));

    const inRange = (m: number) => m >= filters.from && m <= filters.to;
    const rangeMonths: number[] = [];
    for (let m = filters.from; m <= filters.to; m++) rangeMonths.push(m);

    let qtyOk = false;
    for (let m = filters.from; m <= filters.to; m++) {
      if (qtyMonths.has(m)) {
        qtyOk = true;
        break;
      }
    }

    let maxYear = -1;
    for (let m = filters.from; m <= filters.to; m++) maxYear = Math.max(maxYear, yearOfMonth(months, m));
    const yoyCur = new Set<number>();
    const yoyPy = new Set<number>();
    for (let m = filters.from; m <= filters.to; m++) {
      if (yearOfMonth(months, m) === maxYear && prevIdx[m] >= 0 && !partialSet.has(m)) {
        yoyCur.add(m);
        yoyPy.add(prevIdx[m]);
      }
    }
    const yoyOk = yoyCur.size > 0;

    const opLabel = (i: number) => OP_LABELS[sales.dims.op[i]] ?? sales.dims.op[i] ?? "";
    const chLabel = (i: number) => CHANNEL_LABELS[sales.dims.ch[i]] ?? sales.dims.ch[i] ?? "";
    const lab = (i: number) => monthLabel(months, partialSet, i);

    const p1 = (r: number[]) =>
      (filters.op < 0 || r[1] === filters.op) &&
      (filters.ch < 0 || r[2] === filters.ch) &&
      (filters.st < 0 || r[3] === filters.st) &&
      (filters.it < 0 || r[4] === filters.it) &&
      (filters.brand < 0 || r[5] === filters.brand);

    const p2 = (r: number[]) => {
      const im = sales.items[r[0]];
      return (
        (filters.op < 0 || r[2] === filters.op) &&
        (filters.brand < 0 || im[2] === filters.brand) &&
        (filters.it < 0 || im[3] === filters.it)
      );
    };

    const p3 = (r: number[]) =>
      (filters.op < 0 || r[2] === filters.op) &&
      (filters.ch < 0 || sales.custs[r[0]][3] === filters.ch);

    const p4 = (r: number[]) => filters.op < 0 || r[2] === filters.op;

    function groupCube(
      rows: number[][],
      keyFn: (r: number[]) => number,
      pred: (r: number[]) => boolean,
      offset: number,
      monthCol: number | null,
      withYoy: boolean,
    ): Map<number, SalesAgg> {
      const map = new Map<number, SalesAgg>();
      for (const r of rows) {
        if (!pred(r)) continue;
        const k = keyFn(r);
        let a = map.get(k);
        if (!a) {
          a = zeroAgg();
          map.set(k, a);
        }
        const m = monthCol === null ? -1 : r[monthCol];
        if (monthCol === null || inRange(m)) {
          addAgg(a, r, offset);
          a.mths++;
          if (monthCol === null || retMonths.has(m)) a.nr += r[offset];
        }
        if (withYoy && monthCol !== null) {
          if (yoyCur.has(m)) a.cy += r[offset];
          if (yoyPy.has(m)) a.py += r[offset];
        }
      }
      return map;
    }

    const yoy = (a: SalesAgg) => (yoyOk && a.py > 0 ? a.cy / a.py - 1 : Number.NaN);

    const commonCols = <T extends SalesAgg>(): TableColumn<T>[] => [
      numCol("Net sales", (a) => a.n),
      numCol("Returns (Dmg+Exp)", returnValue, (x) =>
        Number.isFinite(x) && x ? <span className="neg">{formatNumber(x)}</span> : formatNumber(x),
      ),
      numCol("Return %", returnPct, (x) => formatPercent(x)),
      numCol("GP %", grossMarginPct, (x) => formatPercent(x)),
      numCol("Cost of sales", (a) => a.c),
      numCol("Gross profit", (a) => a.n - a.c),
      {
        header: "Net qty (pcs)",
        value: (a) => (qtyOk ? a.q : Number.NaN),
        render: (a) => (qtyOk ? formatNumber(a.q) : "–"),
      },
      {
        header: "Prior-yr sales (same mths)",
        value: (a) => a.py,
        render: (a) => (yoyOk ? formatNumber(a.py) : "–"),
      },
      {
        header: "YoY sales %",
        value: yoy,
        render: (a) => <SignedPercent value={yoy(a)} />,
      },
    ];

    return {
      months,
      nM,
      years,
      partialSet,
      retMonths,
      prevIdx,
      inRange,
      rangeMonths,
      qtyOk,
      yoyOk,
      opLabel,
      chLabel,
      lab,
      p1,
      p2,
      p3,
      p4,
      groupCube,
      yoy,
      commonCols,
    };
  }, [sales, filters]);
}

function FilterNote({ fields }: { fields: string }) {
  return (
    <div className="note">
      Filters on this tab: <b>{fields}</b>. Net sales = IN-OT + IN-DTS + CR. Net sales is already after returns.
      Returns = Damaged + Expired reason codes only (good-stock &amp; near-expiry returns are excluded from the
      returns view, but still reduce net sales). <b>Return % = Returns ÷ (Net sales + Returns)</b>. YoY sales % =
      net sales vs the same months of the prior year. GP% = (Net − Cost) ÷ Net.
    </div>
  );
}

// ---------- 1. OVERVIEW ----------
export function OverviewTab({
  sales,
  filters,
  currentMonth,
}: {
  sales: SalesData;
  filters: GlobalFilters;
  currentMonth?: CurrentMonthSummary;
}) {
  const h = useSalesHelpers(sales, filters);
  const [selectedYears, setSelectedYears] = useState<number[]>(() => [...h.years]);
  const [yMode, setYMode] = useState<"bar" | "line">("bar");

  const isCustomPeriod = filters.from !== 0 || filters.to !== h.nM - 1;
  const hasDimFilter =
    filters.op >= 0 || filters.ch >= 0 || filters.st >= 0 || filters.it >= 0 || filters.brand >= 0;

  useEffect(() => {
    const yrsInRange = [...new Set(h.rangeMonths.map((m) => yearOfMonth(h.months, m)))].sort((a, b) => a - b);
    setSelectedYears(yrsInRange.length ? yrsInRange : [...h.years]);
  }, [filters.from, filters.to, h.rangeMonths, h.months, h.years]);

  const monthMap = useMemo(() => {
    const mm = new Map<number, SalesAgg>();
    for (const r of sales.k1) {
      if (!h.p1(r)) continue;
      let a = mm.get(r[0]);
      if (!a) {
        a = zeroAgg();
        mm.set(r[0], a);
      }
      addAgg(a, r, 7);
      if (h.retMonths.has(r[0])) a.nr += r[7];
    }
    return mm;
  }, [sales.k1, h]);

  const activeYears = useMemo(
    () => h.years.filter((y) => selectedYears.includes(y)),
    [h.years, selectedYears],
  );

  const liveExtraMonth = useMemo(() => {
    if (!currentMonth || hasDimFilter) return null;
    if (h.months.includes(currentMonth.month)) return null;
    return {
      year: Number(currentMonth.month.slice(0, 4)),
      monthIdx: Number(currentMonth.month.slice(5, 7)) - 1,
      label: `${MONTH_NAMES[Number(currentMonth.month.slice(5, 7)) - 1]}-${currentMonth.month.slice(2, 4)}*`,
      agg: {
        n: currentMonth.netSales,
        r: currentMonth.dmgExpReturns,
        c: currentMonth.cost,
        q: 0,
        rq: 0,
        nr: currentMonth.netSales,
        cy: 0,
        py: 0,
        mths: 1,
      } satisfies SalesAgg,
    };
  }, [currentMonth, hasDimFilter, h.months]);

  const yearTotals = useMemo(() => {
    const map = new Map<number, number>();
    for (const y of h.years) {
      let sum = 0;
      for (let m = 0; m < h.nM; m++) {
        if (yearOfMonth(h.months, m) === y) {
          sum += monthMap.get(m)?.n ?? 0;
        }
      }
      if (liveExtraMonth && liveExtraMonth.year === y) {
        sum += liveExtraMonth.agg.n;
      }
      map.set(y, sum);
    }
    return map;
  }, [h.years, h.nM, h.months, monthMap, liveExtraMonth]);

  function toggleYear(y: number) {
    setSelectedYears((prev) => {
      if (prev.includes(y)) {
        return prev.length > 1 ? prev.filter((v) => v !== y) : prev;
      }
      return [...prev, y];
    });
  }

  const allYearsSelected = h.years.every((y) => selectedYears.includes(y));

  const yoyChartData = useMemo(() => {
    const monthIndices = isCustomPeriod
      ? [...new Set(h.rangeMonths.map((m) => monthIndexOfMonth(h.months, m)))].sort((a, b) => a - b)
      : MONTH_NAMES.map((_, idx) => idx);
    return {
      labels: monthIndices.map((k) => MONTH_NAMES[k]),
      datasets: activeYears.map((y) => ({
        label: String(y),
        backgroundColor: yearColor(y),
        borderColor: yearColor(y),
        minBarLength: 4,
        tension: 0.25,
        pointRadius: 4,
        data: monthIndices.map((k) => {
          const i = h.months.findIndex(
            (__, ix) => yearOfMonth(h.months, ix) === y && monthIndexOfMonth(h.months, ix) === k,
          );
          if (i >= 0 && monthMap.has(i)) {
            if (isCustomPeriod && !h.inRange(i)) {
              const rangeYears = new Set(h.rangeMonths.map((m) => yearOfMonth(h.months, m)));
              if (rangeYears.has(y)) return null;
            }
            return monthMap.get(i)!.n;
          }
          if (liveExtraMonth && liveExtraMonth.year === y && liveExtraMonth.monthIdx === k) {
            return liveExtraMonth.agg.n;
          }
          return null;
        }),
      })),
    };
  }, [activeYears, h, monthMap, isCustomPeriod, liveExtraMonth]);

  const timelineData = useMemo(() => {
    const appendLive = liveExtraMonth != null && filters.to === h.nM - 1;
    const labels = [...h.rangeMonths.map(h.lab), ...(appendLive ? [liveExtraMonth.label] : [])];
    const netData = [...h.rangeMonths.map((m) => monthMap.get(m)?.n ?? 0), ...(appendLive ? [liveExtraMonth.agg.n] : [])];
    const retData = [
      ...h.rangeMonths.map((m) => (monthMap.get(m) ? -monthMap.get(m)!.r : 0)),
      ...(appendLive ? [-liveExtraMonth.agg.r] : []),
    ];
    const pctData = [
      ...h.rangeMonths.map((m) => {
        const a = monthMap.get(m);
        return a && a.n - a.r > 0 && h.retMonths.has(m) ? (-a.r / (a.n - a.r)) * 100 : null;
      }),
      ...(appendLive
        ? [
            liveExtraMonth.agg.n - liveExtraMonth.agg.r > 0
              ? (-liveExtraMonth.agg.r / (liveExtraMonth.agg.n - liveExtraMonth.agg.r)) * 100
              : null,
          ]
        : []),
    ];
    return {
      labels,
      datasets: [
        { label: "Net sales", data: netData, backgroundColor: "#2f5fd0", minBarLength: 4 },
        { label: "Returns (Dmg+Exp)", data: retData, backgroundColor: "#d64545" },
        { type: "line", label: "Return %", yAxisID: "y1", borderColor: "#e19a1a", backgroundColor: "#e19a1a", data: pctData },
      ],
    };
  }, [h, monthMap, liveExtraMonth, filters.to]);

  const mwyRows = useMemo(() => {
    return MONTH_NAMES.map((name, k) => {
      const ys: Record<number, SalesAgg & { i: number }> = {};
      for (const y of h.years) {
        const i = h.months.findIndex((_, ix) => yearOfMonth(h.months, ix) === y && monthIndexOfMonth(h.months, ix) === k);
        if (i >= 0 && monthMap.has(i)) {
          ys[y] = { ...monthMap.get(i)!, i };
        } else if (liveExtraMonth && liveExtraMonth.year === y && liveExtraMonth.monthIdx === k) {
          ys[y] = { ...liveExtraMonth.agg, i: -1 };
        }
      }
      return { idx: k, name, ys };
    });
  }, [h.months, h.years, monthMap, liveExtraMonth]);

  const mwyCols = useMemo(() => {
    const cols: TableColumn<(typeof mwyRows)[number]>[] = [
      { header: "Month", left: true, value: (r) => r.idx, render: (r) => r.name },
    ];
    for (const y of h.years) {
      cols.push(
        { header: `${y} net`, value: (r) => r.ys[y]?.n ?? Number.NaN, render: (r) => (r.ys[y] ? formatNumber(r.ys[y].n) : "") },
        {
          header: `${y} returns`,
          value: (r) => (r.ys[y] && (r.ys[y].i < 0 || h.retMonths.has(r.ys[y].i)) ? -r.ys[y].r : Number.NaN),
          render: (r) =>
            r.ys[y] && (r.ys[y].i < 0 || h.retMonths.has(r.ys[y].i)) ? (
              <span className="neg">{formatNumber(-r.ys[y].r)}</span>
            ) : (
              ""
            ),
        },
        {
          header: `${y} ret %`,
          value: (r) => (r.ys[y] && (r.ys[y].i < 0 || h.retMonths.has(r.ys[y].i)) ? returnPct(r.ys[y]) : Number.NaN),
          render: (r) =>
            r.ys[y] && (r.ys[y].i < 0 || h.retMonths.has(r.ys[y].i)) ? formatPercent(returnPct(r.ys[y])) : "",
        },
      );
    }
    const lastTwo = (r: (typeof mwyRows)[number]) => {
      const present = h.years.filter((y) => r.ys[y]);
      return present.length > 1 ? r.ys[present[present.length - 1]].n / r.ys[present[present.length - 2]].n - 1 : Number.NaN;
    };
    cols.push({
      header: "YoY sales % (latest vs prior yr)",
      value: lastTwo,
      render: (r) => <SignedPercent value={lastTwo(r)} />,
    });
    return cols;
  }, [h.years, h.retMonths]);

  const breakdowns = useMemo(() => {
    const make = (dimCol: number, labelFn: (k: number) => string) => {
      const g = h.groupCube(sales.k1, (r) => r[dimCol], h.p1, 7, 0, true);
      const totalNet = sumAggMap(g).n;
      const rows = [...g.entries()]
        .map(([k, a]) => ({ ...a, k, label: labelFn(k) }))
        .filter((a) => a.n || a.r);
      return { rows, totalNet };
    };
    return {
      ch: make(2, h.chLabel),
      op: make(1, h.opLabel),
      st: make(3, (k) => sales.dims.st[k] ?? ""),
      it: make(4, (k) => sales.dims.it[k] ?? ""),
    };
  }, [sales.k1, sales.dims, h]);

  const breakdownCols = (totalNet: number): TableColumn<SalesAgg & { k: number; label: string }>[] => [
    { header: "", left: true, value: (a) => a.label, render: (a) => a.label },
    ...h.commonCols<SalesAgg & { k: number; label: string }>().slice(0, 4),
    numCol("Share %", (a) => (totalNet ? a.n / totalNet : Number.NaN), (x) => formatPercent(x)),
    { header: "YoY sales %", value: h.yoy, render: (a) => <SignedPercent value={h.yoy(a)} /> },
  ];

  const channelChartData = useMemo(() => {
    const sorted = breakdowns.ch.rows.slice().sort((a, b) => b.n - a.n);
    return {
      labels: sorted.map((a) => a.label),
      datasets: [{ label: "Net sales", data: sorted.map((a) => a.n), backgroundColor: "#12a594" }],
    };
  }, [breakdowns.ch.rows]);

  const currentMonthCard = useMemo(() => {
    if (currentMonth && !hasDimFilter) {
      const monthName = `${MONTH_NAMES[Number(currentMonth.month.slice(5, 7)) - 1]}-${currentMonth.month.slice(2, 4)}`;
      const retAbs = Math.abs(currentMonth.dmgExpReturns);
      const retDenominator = currentMonth.netSales + retAbs;
      const rPct = retDenominator > 0 ? retAbs / retDenominator : Number.NaN;
      const gpVal = currentMonth.netSales - currentMonth.cost;
      const gpPct = currentMonth.netSales > 0 ? gpVal / currentMonth.netSales : Number.NaN;
      const ach = currentMonth.budget > 0 ? currentMonth.netSales / currentMonth.budget : Number.NaN;
      const yoySameDays =
        currentMonth.lastYearSameDaysSales > 0
          ? currentMonth.netSales / currentMonth.lastYearSameDaysSales - 1
          : Number.NaN;
      return {
        title: `Current month — ${monthName} MTD`,
        badge: `Live DB · to ${formatDmy(currentMonth.lastDate)}`,
        subtitle: `All trading channels (unfiltered). Previous full month: ${formatCompact(currentMonth.prevMonthSales)} QAR.`,
        items: [
          {
            label: `Net sales (${monthName} MTD)`,
            value: formatCompact(currentMonth.netSales),
            sub: `${formatNumber(currentMonth.netSales)} QAR`,
          },
          {
            label: `Budget (${monthName})`,
            value: currentMonth.budget > 0 ? formatCompact(currentMonth.budget) : "–",
            sub: Number.isFinite(ach) ? `${formatPercent(ach)} achieved MTD` : "no budget loaded",
          },
          {
            label: "Returns (Damaged + Expired)",
            value: formatCompact(retAbs),
            sub: `${formatPercent(rPct)} of net sales + returns`,
            tone: "neg" as const,
          },
          {
            label: "Cost of sales",
            value: formatCompact(currentMonth.cost),
            sub: formatNumber(currentMonth.cost),
          },
          {
            label: "Gross profit",
            value: formatCompact(gpVal),
            sub: `${formatPercent(gpPct)} of net sales`,
          },
          {
            label: "YoY (same days)",
            value: Number.isFinite(yoySameDays) ? <SignedPercent value={yoySameDays} /> : "–",
            sub:
              currentMonth.lastYearSameDaysSales > 0
                ? `vs ${formatCompact(currentMonth.lastYearSameDaysSales)} same days last yr`
                : "no prior-year comparison",
          },
        ],
      };
    }

    const latestIdx = filters.to;
    const cur = monthMap.get(latestIdx) ?? zeroAgg();
    const prev = latestIdx > 0 ? monthMap.get(latestIdx - 1) : undefined;
    const py = h.prevIdx[latestIdx] >= 0 ? monthMap.get(h.prevIdx[latestIdx]) : undefined;
    const label = h.lab(latestIdx);
    const momVal = prev && prev.n > 0 ? cur.n / prev.n - 1 : Number.NaN;
    const yoyVal = py && py.n > 0 ? cur.n / py.n - 1 : Number.NaN;

    return {
      title: `Selected month — ${label}`,
      badge: hasDimFilter ? "Filtered view" : "Latest loaded month",
      subtitle: "Reflects all active filters above.",
      items: [
        { label: `Net sales (${label})`, value: formatCompact(cur.n), sub: `${formatNumber(cur.n)} QAR` },
        { label: "Returns (Damaged + Expired)", value: formatCompact(returnValue(cur)), sub: formatNumber(returnValue(cur)), tone: "neg" as const },
        { label: "Return %", value: formatPercent(returnPct(cur)), sub: "returns ÷ (net sales + returns)" },
        { label: "Cost of sales", value: formatCompact(cur.c), sub: formatNumber(cur.c) },
        { label: "Gross profit", value: formatCompact(cur.n - cur.c), sub: `${formatPercent(grossMarginPct(cur))} of net sales` },
        {
          label: "vs Prior month / YoY",
          value: Number.isFinite(momVal) ? <SignedPercent value={momVal} /> : "–",
          sub: Number.isFinite(yoyVal) ? `YoY: ${(yoyVal > 0 ? "+" : "") + (yoyVal * 100).toFixed(1)}%` : "no prior year",
        },
      ],
    };
  }, [currentMonth, hasDimFilter, filters.to, monthMap, h]);

  const activeKpiBlock = useMemo(() => {
    if (!isCustomPeriod) return currentMonthCard;
    const K = zeroAgg();
    let commonCount = 0;
    let cy = 0;
    let py = 0;
    for (const m of h.rangeMonths) {
      const a = monthMap.get(m);
      if (!a) continue;
      K.n += a.n;
      K.r += a.r;
      K.c += a.c;
      K.nr += a.nr;
      if (!h.partialSet.has(m) && h.prevIdx[m] >= 0 && monthMap.get(h.prevIdx[m])) {
        cy += a.n;
        py += monthMap.get(h.prevIdx[m])!.n;
        commonCount++;
      }
    }
    const rangeLabel =
      filters.from === filters.to ? h.lab(filters.from) : `${h.lab(filters.from)} – ${h.lab(filters.to)}`;
    return {
      title: `Selected period — ${rangeLabel}`,
      subtitle: "Reflects selected period and all active filters.",
      items: [
        { label: `Net sales (${rangeLabel})`, value: formatCompact(K.n), sub: `${formatNumber(K.n)} QAR` },
        { label: "Returns (Damaged + Expired)", value: formatCompact(returnValue(K)), sub: formatNumber(returnValue(K)), tone: "neg" as const },
        { label: "Return % (of net sales + returns)", value: formatPercent(returnPct(K)), sub: "returns ÷ (net sales + returns)" },
        { label: "Cost of sales", value: formatCompact(K.c), sub: formatNumber(K.c) },
        { label: "Gross profit", value: formatCompact(K.n - K.c), sub: `${formatPercent(grossMarginPct(K))} of net sales` },
        {
          label: "YoY sales growth",
          value: commonCount && py > 0 ? <SignedPercent value={cy / py - 1} /> : "–",
          sub: commonCount && py > 0 ? `vs prior year, same ${commonCount} full month${commonCount > 1 ? "s" : ""}` : "no prior year to compare",
        },
      ],
    };
  }, [isCustomPeriod, currentMonthCard, h, monthMap, filters.from, filters.to]);

  return (
    <div>
      <FilterNote fields="month range, OP type, channel, sale type, item type, brand" />

      <div className="v2td-cur-month">
        <div className="v2td-cur-month-head">
          <div>
            <b>{activeKpiBlock.title}</b>
            <span className="note" style={{ margin: "0 0 0 8px" }}>
              {activeKpiBlock.subtitle}
            </span>
          </div>
        </div>
        <KpiGrid items={activeKpiBlock.items} />
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Net sales by month — 3-year comparison</h3>
        <div className="chips" role="group" aria-label="Year legend filter">
          <button
            type="button"
            className={`preset-btn ${allYearsSelected ? "on" : ""}`}
            onClick={() => setSelectedYears([...h.years])}
          >
            All {h.years.length} years
          </button>
          {[...h.years].reverse().map((y) => {
            const on = selectedYears.includes(y);
            const color = yearColor(y);
            const total = yearTotals.get(y) ?? 0;
            return (
              <button
                key={y}
                type="button"
                className="chip"
                onClick={() => toggleYear(y)}
                style={{
                  borderColor: color,
                  background: on ? color : "#fff",
                  color: on ? "#fff" : color,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 2,
                    background: on ? "#fff" : color,
                    display: "inline-block",
                  }}
                />
                {y} ({formatCompact(total)})
              </button>
            );
          })}
          <span style={{ flex: 1 }} />
          <button type="button" className={`b ${yMode === "bar" ? "on" : ""}`} onClick={() => setYMode("bar")}>
            Bars
          </button>
          <button type="button" className={`b ${yMode === "line" ? "on" : ""}`} onClick={() => setYMode("line")}>
            Line
          </button>
          <span className="note" style={{ margin: 0 }}>
            Click a legend pill to filter years.
          </span>
        </div>
        <ChartCanvas
          type={yMode}
          data={yoyChartData}
          tall
          options={{
            plugins: {
              legend: { display: true, position: "top", labels: { boxWidth: 12, font: { size: 12 } } },
              tooltip: {
                callbacks: {
                  label: (c: { dataset: { label?: string }; raw: unknown }) =>
                    ` ${c.dataset.label ?? ""}: ${formatNumber(Number(c.raw))} QAR`,
                },
              },
            },
          }}
        />
      </div>

      <div className="grid">
        <div className="card">
          <h3>Net sales, returns &amp; return % — selected months</h3>
          <ChartCanvas
            type="bar"
            data={timelineData}
            options={{
              scales: {
                y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
                y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => `${v}%` } },
                x: { grid: { display: false } },
              },
            }}
          />
        </div>
        <div className="card">
          <h3>Month-wise by year</h3>
          <DataTable columns={mwyCols} rows={mwyRows} rowKey={(r) => r.name} searchable={false} defaultSortCol={0} defaultSortDir={1} limit={12} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>By channel</h3>
          <DataTable columns={breakdownCols(breakdowns.ch.totalNet)} rows={breakdowns.ch.rows} rowKey={(r) => String(r.k)} searchable={false} defaultSortCol={1} />
        </div>
        <div className="card">
          <h3>By OP type</h3>
          <DataTable columns={breakdownCols(breakdowns.op.totalNet)} rows={breakdowns.op.rows} rowKey={(r) => String(r.k)} searchable={false} defaultSortCol={1} />
          <h3 style={{ marginTop: 14 }}>By item type</h3>
          <DataTable columns={breakdownCols(breakdowns.it.totalNet)} rows={breakdowns.it.rows} rowKey={(r) => String(r.k)} searchable={false} defaultSortCol={1} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>By sale type</h3>
          <DataTable columns={breakdownCols(breakdowns.st.totalNet)} rows={breakdowns.st.rows} rowKey={(r) => String(r.k)} searchable={false} defaultSortCol={1} />
        </div>
        <div className="card">
          <h3>Net sales by channel</h3>
          <ChartCanvas
            type="bar"
            data={channelChartData}
            options={{
              indexAxis: "y",
              scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
            }}
          />
        </div>
      </div>
    </div>
  );
}

// ---------- 2. BRAND ----------
export function BrandTab({
  sales,
  filters,
  currentMonth,
}: {
  sales: SalesData;
  filters: GlobalFilters;
  currentMonth?: CurrentMonthSummary;
}) {
  const h = useSalesHelpers(sales, filters);
  const hasDimFilter =
    filters.op >= 0 || filters.ch >= 0 || filters.st >= 0 || filters.it >= 0 || filters.brand >= 0;

  const { rows, totalNet, top15, heatCols, heatRows } = useMemo(() => {
    const g = h.groupCube(sales.k1, (r) => r[5], h.p1, 7, 0, true);
    const total = sumAggMap(g).n;
    const list = [...g.entries()]
      .map(([k, a]) => ({ ...a, k, name: sales.dims.brand[k] ?? "" }))
      .filter((a) => a.n || a.r);
    const sorted = list.slice().sort((a, b) => b.n - a.n);

    const mp = new Map<string, number>();
    for (const r of sales.k1) {
      if (!h.p1(r) || !h.inRange(r[0])) continue;
      const key = `${r[5]}|${r[0]}`;
      mp.set(key, (mp.get(key) ?? 0) + r[7]);
    }

    const descMonths = [...h.rangeMonths].reverse();
    const includeLiveCur =
      !hasDimFilter &&
      filters.to === h.nM - 1 &&
      currentMonth?.byBrand != null &&
      !h.months.includes(currentMonth.month);
    const liveLabel = includeLiveCur
      ? `${MONTH_NAMES[Number(currentMonth!.month.slice(5, 7)) - 1]}-${currentMonth!.month.slice(2, 4)}*`
      : null;

    const hCols = [...(liveLabel ? [liveLabel] : []), ...descMonths.map(h.lab)];
    const hRows = sorted.slice(0, 25).map((a) => ({
      label: a.name,
      values: [
        ...(includeLiveCur ? [currentMonth!.byBrand![a.name.trim().toUpperCase()] ?? 0] : []),
        ...descMonths.map((m) => mp.get(`${a.k}|${m}`) ?? 0),
      ],
    }));

    return { rows: list, totalNet: total, top15: sorted.slice(0, 15), heatCols: hCols, heatRows: hRows };
  }, [sales.k1, sales.dims.brand, h, hasDimFilter, filters.to, currentMonth]);

  const cols = useMemo<TableColumn<(typeof rows)[number]>[]>(() => {
    const c = h.commonCols<(typeof rows)[number]>();
    return [
      { header: "Brand", left: true, value: (a) => a.name, render: (a) => a.name },
      c[0],
      numCol("Share %", (a) => (totalNet ? a.n / totalNet : Number.NaN), (x) => formatPercent(x)),
      ...c.slice(1),
    ];
  }, [h, totalNet]);

  const chartData = useMemo(
    () => ({
      labels: top15.map((a) => a.name),
      datasets: [
        { label: "Net sales", data: top15.map((a) => a.n), backgroundColor: "#2f5fd0" },
        {
          type: "line",
          label: "Return %",
          yAxisID: "y1",
          borderColor: "#d64545",
          backgroundColor: "#d64545",
          showLine: false,
          data: top15.map((a) => returnPct(a) * 100),
        },
      ],
    }),
    [top15],
  );

  return (
    <div>
      <FilterNote fields="month range, OP type, channel, sale type, item type, brand" />
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Top 15 brands — net sales &amp; return %</h3>
        <ChartCanvas
          type="bar"
          data={chartData}
          tall
          options={{
            scales: {
              y: { ticks: { callback: (v: number) => formatCompact(v) } },
              y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => `${v}%` } },
              x: { ticks: { maxRotation: 60, font: { size: 10 } } },
            },
          }}
        />
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Brand performance</h3>
        <DataTable columns={cols} rows={rows} rowKey={(r) => String(r.k)} searchText={(r) => r.name} defaultSortCol={1} />
      </div>
      <div className="card">
        <h3>Brand × month — net sales (top 25 brands)</h3>
        <HeatmapTable title="Brand" columns={heatCols} rows={heatRows} />
      </div>
    </div>
  );
}

// ---------- 3. ITEM ----------
export function ItemTab({ sales, filters }: { sales: SalesData; filters: GlobalFilters }) {
  const h = useSalesHelpers(sales, filters);
  const [selectedKey, setSelectedKey] = useState<number | null>(null);

  const { rows, totalNet } = useMemo(() => {
    const g = h.groupCube(sales.k2, (r) => r[0], h.p2, 3, 1, true);
    const total = sumAggMap(g).n;
    const list = [...g.entries()]
      .map(([k, a]) => ({
        ...a,
        k,
        code: sales.items[k][0],
        name: sales.items[k][1],
        brand: sales.dims.brand[sales.items[k][2]] ?? "",
        itemType: sales.dims.it[sales.items[k][3]] ?? "",
      }))
      .filter((a) => a.n || a.r);
    return { rows: list, totalNet: total };
  }, [sales, h]);

  const cols = useMemo<TableColumn<(typeof rows)[number]>[]>(() => {
    const c = h.commonCols<(typeof rows)[number]>();
    return [
      { header: "Code", left: true, value: (a) => a.code },
      { header: "Item", left: true, value: (a) => a.name },
      { header: "Brand", left: true, value: (a) => a.brand },
      { header: "Type", left: true, value: (a) => a.itemType },
      c[0],
      numCol("Share %", (a) => (totalNet ? a.n / totalNet : Number.NaN), (x) => formatPercent(x)),
      ...c.slice(1),
    ];
  }, [h, totalNet]);

  const drillData = useMemo(() => {
    if (selectedKey == null) return null;
    const mm = new Map<number, SalesAgg>();
    for (const r of sales.k2) {
      if (r[0] !== selectedKey || !h.p4(r)) continue;
      let a = mm.get(r[1]);
      if (!a) {
        a = zeroAgg();
        mm.set(r[1], a);
      }
      addAgg(a, r, 3);
    }
    return {
      labels: h.rangeMonths.map(h.lab),
      datasets: [
        { label: "Net sales", data: h.rangeMonths.map((m) => mm.get(m)?.n ?? 0), backgroundColor: "#2f5fd0" },
        { label: "Returns (Dmg+Exp)", data: h.rangeMonths.map((m) => (mm.get(m) ? -mm.get(m)!.r : 0)), backgroundColor: "#d64545" },
      ],
    };
  }, [selectedKey, sales.k2, h]);

  return (
    <div>
      <FilterNote fields="month range, OP type, brand, item type (channel & sale type not available per item)" />
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>
          Item performance <span className="note">— click a row for the monthly trend</span>
        </h3>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => String(r.k)}
          searchText={(r) => `${r.code} ${r.name} ${r.brand}`}
          defaultSortCol={4}
          onRowClick={(r) => setSelectedKey(r.k)}
          isSelected={(r) => selectedKey === r.k}
        />
      </div>
      <div className="card">
        <h3>
          {selectedKey != null
            ? `${sales.items[selectedKey][0]} — ${sales.items[selectedKey][1]}`
            : "Select a row"}
        </h3>
        {drillData && <ChartCanvas type="bar" data={drillData} />}
      </div>
    </div>
  );
}

// ---------- 4. CUSTOMER ----------
export function CustomerTab({ sales, filters }: { sales: SalesData; filters: GlobalFilters }) {
  const h = useSalesHelpers(sales, filters);
  const [selectedKey, setSelectedKey] = useState<number | null>(null);

  const { rows, totalNet } = useMemo(() => {
    const g = h.groupCube(sales.k3, (r) => r[0], h.p3, 3, 1, true);
    const total = sumAggMap(g).n;
    const list = [...g.entries()]
      .map(([k, a]) => ({
        ...a,
        k,
        code: sales.custs[k][0],
        name: sales.custs[k][1],
        group: sales.custs[k][2],
        channel: h.chLabel(sales.custs[k][3]),
      }))
      .filter((a) => a.n || a.r);
    return { rows: list, totalNet: total };
  }, [sales, h]);

  const cols = useMemo<TableColumn<(typeof rows)[number]>[]>(() => {
    const c = h.commonCols<(typeof rows)[number]>();
    return [
      { header: "Code", left: true, value: (a) => a.code },
      { header: "Customer", left: true, value: (a) => a.name },
      { header: "Group", left: true, value: (a) => a.group },
      { header: "Channel", left: true, value: (a) => a.channel },
      c[0],
      numCol("Share %", (a) => (totalNet ? a.n / totalNet : Number.NaN), (x) => formatPercent(x)),
      ...c.slice(1),
    ];
  }, [h, totalNet]);

  const drillData = useMemo(() => {
    if (selectedKey == null) return null;
    const mm = new Map<number, SalesAgg>();
    for (const r of sales.k3) {
      if (r[0] !== selectedKey || !h.p4(r)) continue;
      let a = mm.get(r[1]);
      if (!a) {
        a = zeroAgg();
        mm.set(r[1], a);
      }
      addAgg(a, r, 3);
    }
    return {
      labels: h.rangeMonths.map(h.lab),
      datasets: [
        { label: "Net sales", data: h.rangeMonths.map((m) => mm.get(m)?.n ?? 0), backgroundColor: "#2f5fd0" },
        { label: "Returns (Dmg+Exp)", data: h.rangeMonths.map((m) => (mm.get(m) ? -mm.get(m)!.r : 0)), backgroundColor: "#d64545" },
      ],
    };
  }, [selectedKey, sales.k3, h]);

  return (
    <div>
      <FilterNote fields="month range, OP type, channel (brand, item & sale type not available per customer)" />
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>
          Customer performance <span className="note">— click a row for the monthly trend</span>
        </h3>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => String(r.k)}
          searchText={(r) => `${r.code} ${r.name} ${r.group}`}
          defaultSortCol={4}
          onRowClick={(r) => setSelectedKey(r.k)}
          isSelected={(r) => selectedKey === r.k}
        />
      </div>
      <div className="card">
        <h3>
          {selectedKey != null
            ? `${sales.custs[selectedKey][0]} — ${sales.custs[selectedKey][1]}`
            : "Select a row"}
        </h3>
        {drillData && <ChartCanvas type="bar" data={drillData} />}
      </div>
    </div>
  );
}

// ---------- 5 & 8. SALESMAN / DTS SALESMAN ----------
export function SalesmanTab({
  sales,
  filters,
  fixedOp,
}: {
  sales: SalesData;
  filters: GlobalFilters;
  fixedOp: number;
}) {
  const h = useSalesHelpers(sales, filters);
  const [selectedKey, setSelectedKey] = useState<number | null>(null);

  const pred = useMemo(
    () => (r: number[]) => (fixedOp >= 0 ? r[2] === fixedOp : filters.op < 0 || r[2] === filters.op),
    [fixedOp, filters.op],
  );

  const { rows, total, activeCount, avgNet, avgRet, heatRows } = useMemo(() => {
    const g = h.groupCube(sales.k4, (r) => r[0], pred, 3, 1, true);
    const act = new Map<number, { nc: number; ns: number; n: number; op: Map<number, number> }>();
    const monthCell = new Map<string, number>();

    for (const r of sales.k4) {
      if (!pred(r) || !h.inRange(r[1])) continue;
      let a = act.get(r[0]);
      if (!a) {
        a = { nc: 0, ns: 0, n: 0, op: new Map() };
        act.set(r[0], a);
      }
      if (r[3] > 0) {
        a.nc += r[8];
        a.ns += r[9];
        a.n++;
      }
      a.op.set(r[2], (a.op.get(r[2]) ?? 0) + r[3]);
      const cellKey = `${r[0]}|${r[1]}`;
      monthCell.set(cellKey, (monthCell.get(cellKey) ?? 0) + r[3]);
    }

    const list = [...g.entries()]
      .map(([k, a]) => {
        const x = act.get(k) ?? { nc: 0, ns: 0, n: 0, op: new Map<number, number>() };
        let bestOp = -1;
        let bestVal = -1e18;
        for (const [o, v] of x.op) {
          if (v > bestVal) {
            bestVal = v;
            bestOp = o;
          }
        }
        return {
          ...a,
          k,
          rank: 0,
          code: sales.smen[k][0],
          name: sales.smen[k][1],
          op: bestOp,
          avgc: x.n ? x.nc / x.n : 0,
          avgs: x.n ? x.ns / x.n : 0,
          am: x.n,
        };
      })
      .filter((a) => a.n || a.r)
      .sort((a, b) => b.n - a.n);

    list.forEach((a, i) => {
      a.rank = i + 1;
    });

    const T = sumAggMap(g);
    const active = list.filter((a) => a.n > 0);
    const avgN = active.length ? active.reduce((s, a) => s + a.n, 0) / active.length : 0;

    const descMonths = [...h.rangeMonths].reverse();
    const hRows = list.slice(0, 40).map((a) => ({
      label: a.name,
      values: descMonths.map((m) => monthCell.get(`${a.k}|${m}`) ?? 0),
    }));

    return {
      rows: list,
      total: T,
      activeCount: active.length,
      avgNet: avgN,
      avgRet: returnPct(T),
      heatRows: hRows,
    };
  }, [sales, h, pred]);

  const cols = useMemo<TableColumn<(typeof rows)[number]>[]>(
    () => [
      numCol("#", (a) => a.rank, (x) => x),
      { header: "Code", left: true, value: (a) => a.code },
      { header: "Salesman", left: true, value: (a) => a.name },
      { header: "OP", left: true, value: (a) => a.op, render: (a) => (a.op >= 0 ? sales.dims.op[a.op] : "") },
      numCol("Net sales", (a) => a.n),
      numCol("Index", (a) => (avgNet ? a.n / avgNet : Number.NaN), (x) => (Number.isFinite(x) ? x.toFixed(2) : "–")),
      numCol("Returns (Dmg+Exp)", returnValue, (x) =>
        Number.isFinite(x) && x ? <span className="neg">{formatNumber(x)}</span> : formatNumber(x),
      ),
      {
        header: "Return %",
        value: returnPct,
        render: (a) => <span className={returnPct(a) > 1.5 * avgRet ? "warn" : undefined}>{formatPercent(returnPct(a))}</span>,
      },
      numCol("GP %", grossMarginPct, (x) => formatPercent(x)),
      numCol("Cost of sales", (a) => a.c),
      numCol("Gross profit", (a) => a.n - a.c),
      numCol("Avg cust / mth", (a) => a.avgc),
      numCol("Avg SKUs / mth", (a) => a.avgs),
      numCol("Net / cust / mth", (a) => (a.avgc && a.am ? a.n / (a.avgc * a.am) : Number.NaN)),
      {
        header: "Prior-yr sales (same mths)",
        value: (a) => a.py,
        render: (a) => (h.yoyOk ? formatNumber(a.py) : "–"),
      },
      { header: "YoY sales %", value: h.yoy, render: (a) => <SignedPercent value={h.yoy(a)} /> },
    ],
    [sales.dims.op, avgNet, avgRet, h],
  );

  const topChartData = useMemo(() => {
    const top = rows.slice(0, 15);
    return {
      labels: top.map((a) => a.name.split(" ").slice(0, 2).join(" ")),
      datasets: [{ label: "Net sales", data: top.map((a) => a.n), backgroundColor: "#2f5fd0" }],
    };
  }, [rows]);

  const scatterData = useMemo(() => {
    const active = rows.filter((a) => a.n > 0);
    return {
      datasets: [
        {
          label: "Salesman",
          backgroundColor: "rgba(47,95,208,.65)",
          data: active.map((a) => ({ x: a.n, y: returnPct(a) * 100, n: a.name })),
        },
      ],
    };
  }, [rows]);

  const drill = useMemo(() => {
    if (selectedKey == null) return null;
    const selYearIndices = new Set(h.rangeMonths.map((m) => h.years.indexOf(yearOfMonth(h.months, m))));
    const mm = new Map<number, SalesAgg>();
    for (const r of sales.k4) {
      if (r[0] !== selectedKey || !pred(r)) continue;
      let a = mm.get(r[1]);
      if (!a) {
        a = zeroAgg();
        mm.set(r[1], a);
      }
      addAgg(a, r, 3);
    }
    const cm = new Map<number, { n: number; r: number }>();
    for (const r of sales.k5) {
      if (r[0] === selectedKey && selYearIndices.has(r[2])) {
        const a = cm.get(r[1]) ?? { n: 0, r: 0 };
        a.n += r[3];
        a.r += r[4];
        cm.set(r[1], a);
      }
    }
    const im = new Map<number, { n: number; q: number; r: number }>();
    for (const r of sales.k7) {
      if (r[0] === selectedKey && selYearIndices.has(r[2])) {
        const a = im.get(r[1]) ?? { n: 0, q: 0, r: 0 };
        a.n += r[3];
        a.q += r[4];
        a.r += r[5];
        im.set(r[1], a);
      }
    }
    const bm = new Map<number, { n: number; r: number }>();
    for (const r of sales.k5b) {
      if (r[0] === selectedKey && selYearIndices.has(r[2])) {
        const a = bm.get(r[1]) ?? { n: 0, r: 0 };
        a.n += r[3];
        a.r += r[4];
        bm.set(r[1], a);
      }
    }

    return {
      title: `Drill-down: ${sales.smen[selectedKey][0]} — ${sales.smen[selectedKey][1]} (calendar year(s) ${[...selYearIndices].map((i) => h.years[i]).join(", ")})`,
      chart: {
        labels: h.rangeMonths.map(h.lab),
        datasets: [
          { label: "Net sales", data: h.rangeMonths.map((m) => mm.get(m)?.n ?? 0), backgroundColor: "#2f5fd0" },
          { label: "Returns (Dmg+Exp)", data: h.rangeMonths.map((m) => (mm.get(m) ? -mm.get(m)!.r : 0)), backgroundColor: "#d64545" },
        ],
      },
      custs: [...cm.entries()].map(([k, a]) => ({ k, name: sales.custs[k][1], n: a.n, r: a.r })).filter((x) => x.n > 0),
      items: [...im.entries()].map(([k, a]) => ({ k, name: sales.items[k][1], n: a.n, q: a.q, r: a.r })).filter((x) => x.n > 0),
      brands: [...bm.entries()].map(([k, a]) => ({ k, name: sales.dims.brand[k] ?? "", n: a.n, r: a.r })).filter((x) => x.n > 0),
    };
  }, [selectedKey, sales, h, pred]);

  const drillRetCol = <T extends { n: number; r: number }>(): TableColumn<T> => ({
    header: "Return %",
    value: (x) => (x.n - x.r > 0 ? -x.r / (x.n - x.r) : Number.NaN),
    render: (x) => formatPercent(x.n - x.r > 0 ? -x.r / (x.n - x.r) : Number.NaN),
  });

  return (
    <div>
      <div className="note">
        {fixedOp >= 0 ? "DTS (van-sales) salesmen only. " : ""}
        Filters: month range{fixedOp >= 0 ? "" : ", OP type"}. Click a salesman to see customers, items sold most and least.
      </div>
      <KpiGrid
        items={[
          { label: "Active salesmen", value: formatNumber(activeCount) },
          { label: "Net sales", value: formatCompact(total.n), sub: formatNumber(total.n) },
          { label: "Avg net / salesman", value: formatCompact(avgNet), sub: "selected months" },
          { label: "Returns (Dmg+Exp)", value: formatCompact(returnValue(total)), sub: `${formatPercent(avgRet)} of net + returns`, tone: "neg" },
          { label: "GP %", value: formatPercent(grossMarginPct(total)) },
          {
            label: "Top salesman",
            value: activeCount ? rows[0].name.split(" ").slice(0, 2).join(" ") : "–",
            sub: activeCount ? formatCompact(rows[0].n) : "",
          },
        ]}
      />
      <div className="grid">
        <div className="card">
          <h3>Top 15 salesmen — net sales</h3>
          <ChartCanvas
            type="bar"
            data={topChartData}
            tall
            options={{
              indexAxis: "y",
              scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
            }}
          />
        </div>
        <div className="card">
          <h3>Net sales vs return % (each dot = salesman)</h3>
          <ChartCanvas
            type="scatter"
            data={scatterData}
            tall
            options={{
              plugins: {
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    label: (c: { raw: { n: string; x: number; y: number } }) =>
                      `${c.raw.n} — net ${formatNumber(c.raw.x)}, return ${c.raw.y.toFixed(1)}%`,
                  },
                },
              },
              scales: {
                x: { ticks: { callback: (v: number) => formatCompact(v) }, title: { display: true, text: "Net sales" } },
                y: { ticks: { callback: (v: number) => `${v}%` }, title: { display: true, text: "Return %" } },
              },
            }}
          />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>
          Salesman performance{" "}
          <span className="note">
            — click a row. Index = net ÷ average of active salesmen. <span className="warn">Amber</span> = return % above 1.5× group average.
          </span>
        </h3>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => String(r.k)}
          searchText={(r) => `${r.code} ${r.name}`}
          defaultSortCol={4}
          onRowClick={(r) => setSelectedKey(r.k)}
          isSelected={(r) => selectedKey === r.k}
        />
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>{drill ? drill.title : "Select a salesman"}</h3>
        {drill && (
          <>
            <ChartCanvas type="bar" data={drill.chart} height={240} />
            <div className="grid" style={{ margin: "14px 0 0" }}>
              <div>
                <b>Most sold customers</b>
                <DataTable
                  columns={(n) => [{ header: "Customer", left: true, value: (x) => x.name }, n("Net sales", (x) => x.n), drillRetCol()]}
                  rows={drill.custs}
                  rowKey={(x) => String(x.k)}
                  searchable={false}
                  defaultSortCol={1}
                  limit={15}
                  maxHeight="420px"
                />
              </div>
              <div>
                <b>Most sold items</b>
                <DataTable
                  columns={(n) => [{ header: "Item", left: true, value: (x) => x.name }, n("Net sales", (x) => x.n), n("Qty (pcs)", (x) => x.q), drillRetCol()]}
                  rows={drill.items}
                  rowKey={(x) => String(x.k)}
                  searchable={false}
                  defaultSortCol={1}
                  limit={15}
                  maxHeight="420px"
                />
              </div>
              <div>
                <b>Least sold items</b>
                <DataTable
                  columns={(n) => [{ header: "Item (lowest net sales > 0)", left: true, value: (x) => x.name }, n("Net sales", (x) => x.n), n("Qty (pcs)", (x) => x.q), drillRetCol()]}
                  rows={drill.items}
                  rowKey={(x) => String(x.k)}
                  searchable={false}
                  defaultSortCol={1}
                  defaultSortDir={1}
                  limit={15}
                  maxHeight="420px"
                />
              </div>
              <div>
                <b>Brands</b>
                <DataTable
                  columns={(n) => [{ header: "Brand", left: true, value: (x) => x.name }, n("Net sales", (x) => x.n), drillRetCol()]}
                  rows={drill.brands}
                  rowKey={(x) => String(x.k)}
                  searchable={false}
                  defaultSortCol={1}
                  limit={15}
                  maxHeight="420px"
                />
              </div>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h3>Salesman × month — net sales (top 40)</h3>
        <HeatmapTable title="Salesman" columns={[...h.rangeMonths].reverse().map(h.lab)} rows={heatRows} />
      </div>
    </div>
  );
}

// ---------- 6. SALES RETURNS ----------
export function ReturnsTab({ sales, filters }: { sales: SalesData; filters: GlobalFilters }) {
  const h = useSalesHelpers(sales, filters);
  const [retYear, setRetYear] = useState<number>(() => h.years[h.years.length - 1]);
  const [retMetric, setRetMetric] = useState<"v" | "p">("v");
  const prevYear = retYear - 1;

  const computed = useMemo(() => {
    const mon = (y: number, rg: number[]) => {
      const a = new Array<number>(12).fill(0);
      const n = new Array<number>(12).fill(0);
      const tt = new Array<number>(12).fill(0);
      for (const r of sales.k1) {
        if (!h.p1(r)) continue;
        const m = r[0];
        if (yearOfMonth(h.months, m) !== y) continue;
        const k = monthIndexOfMonth(h.months, m);
        n[k] += r[7];
        if (r[6] === 1 || r[6] === 2) tt[k] += -r[8];
        if (rg.includes(r[6])) a[k] += -r[8];
      }
      return { a, n, tt };
    };
    const has = (y: number, k: number) => {
      const i = h.months.indexOf(`${y}-${String(k + 1).padStart(2, "0")}`);
      return i >= 0 && h.retMonths.has(i);
    };
    const series = (y: number, rg: number[]) => {
      const { a, n, tt } = mon(y, rg);
      return MONTH_NAMES.map((_, k) =>
        has(y, k) ? (retMetric === "v" ? a[k] : n[k] + tt[k] > 0 ? (a[k] / (n[k] + tt[k])) * 100 : null) : null,
      );
    };
    const okM = (k: number) =>
      has(retYear, k) &&
      has(prevYear, k) &&
      !h.partialSet.has(h.months.indexOf(`${retYear}-${String(k + 1).padStart(2, "0")}`));
    const cm = MONTH_NAMES.filter((_, k) => okM(k));
    const cmLabel = cm.length ? `${cm[0]}–${cm[cm.length - 1]} (same months)` : "no common months";
    const totalY = (y: number, rg: number[]) => {
      const { a, n, tt } = mon(y, rg);
      let s = 0;
      let nn = 0;
      for (let k = 0; k < 12; k++) {
        if (okM(k)) {
          s += a[k];
          nn += n[k] + tt[k];
        }
      }
      return { s, nn };
    };

    const dm = new Map<number, { r: number; q: number }>();
    for (const r of sales.k6) {
      if (!h.inRange(r[0]) || !(filters.op < 0 || r[1] === filters.op) || !(filters.ch < 0 || r[2] === filters.ch)) continue;
      const a = dm.get(r[3]) ?? { r: 0, q: 0 };
      a.r += -r[4];
      a.q += -r[5];
      dm.set(r[3], a);
    }
    const reasonRows = [...dm.entries()].map(([k, a]) => ({
      k,
      desc: sales.rdl[k][0],
      group: sales.rgs[sales.rdl[k][1]],
      r: a.r,
      q: a.q,
    }));
    const reasonTotal = reasonRows.reduce((s, a) => s + a.r, 0);

    const byBrand = [...h.groupCube(sales.k1, (r) => r[5], h.p1, 7, 0, false).entries()]
      .map(([k, a]) => ({ ...a, k, name: sales.dims.brand[k] ?? "" }))
      .filter((a) => a.r < 0);
    const byCh = [...h.groupCube(sales.k1, (r) => r[2], h.p1, 7, 0, false).entries()]
      .map(([k, a]) => ({ ...a, k, name: h.chLabel(k) }))
      .filter((a) => a.r < 0);
    const byItem = [...h.groupCube(sales.k2, (r) => r[0], h.p2, 3, 1, false).entries()]
      .map(([k, a]) => ({ ...a, k, name: sales.items[k][1] }))
      .filter((a) => a.r < 0)
      .sort((a, b) => a.r - b.r)
      .slice(0, 15);
    const byCust = [...h.groupCube(sales.k3, (r) => r[0], h.p3, 3, 1, false).entries()]
      .map(([k, a]) => ({ ...a, k, name: sales.custs[k][1] }))
      .filter((a) => a.r < 0)
      .sort((a, b) => a.r - b.r)
      .slice(0, 15);

    return {
      cmLabel,
      d1: totalY(retYear, [1]),
      e1: totalY(retYear, [2]),
      d0: totalY(prevYear, [1]),
      e0: totalY(prevYear, [2]),
      chartDmg: {
        labels: [...MONTH_NAMES],
        datasets: [
          { label: String(retYear), backgroundColor: "#d64545", data: series(retYear, [1]) },
          { type: "line", label: String(prevYear), borderColor: "#14213d", backgroundColor: "#14213d", borderDash: [5, 4], pointRadius: 4, spanGaps: false, data: series(prevYear, [1]) },
        ],
      },
      chartExp: {
        labels: [...MONTH_NAMES],
        datasets: [
          { label: String(retYear), backgroundColor: "#e19a1a", data: series(retYear, [2]) },
          { type: "line", label: String(prevYear), borderColor: "#14213d", backgroundColor: "#14213d", borderDash: [5, 4], pointRadius: 4, spanGaps: false, data: series(prevYear, [2]) },
        ],
      },
      chartComb: {
        labels: [...MONTH_NAMES],
        datasets: [
          { label: String(retYear), backgroundColor: "#8e5bd0", data: series(retYear, [1, 2]) },
          { type: "line", label: String(prevYear), borderColor: "#14213d", backgroundColor: "#14213d", borderDash: [5, 4], pointRadius: 4, spanGaps: false, data: series(prevYear, [1, 2]) },
        ],
      },
      reasonRows,
      reasonTotal,
      byBrand,
      byCh,
      byItem,
      byCust,
    };
  }, [sales, filters, h, retYear, prevYear, retMetric]);

  const isPct = retMetric === "p";
  const yOpt = {
    scales: {
      y: { ticks: { callback: (v: number) => (isPct ? `${v}%` : formatCompact(v)) }, grid: { color: "#eef1f6" } },
      x: { grid: { display: false } },
    },
  };

  const retCols = (header: string): TableColumn<SalesAgg & { k: number; name: string }>[] => [
    { header, left: true, value: (a) => a.name },
    numCol("Net sales", (a) => a.n),
    numCol("Returns", returnValue, (x) => <span className="neg">{formatNumber(x)}</span>),
    numCol("Return %", returnPct, (x) => formatPercent(x)),
  ];

  return (
    <div>
      <div className="note">
        Only <b>Damaged</b> (Market Damage, HHT-Market Damage, HHT-Package Damage) and <b>Expired</b> (Market
        Expired, HHT-Market Expired) reason codes are shown — Good-stock and Near-expiry returns are excluded.
        Filters: OP type, channel, sale type, item type, brand. Bars = selected year, line = previous year (same
        months with reason data).
      </div>
      <div className="ctl">
        <label>
          Current year (bars)
          <select value={retYear} onChange={(e) => setRetYear(Number(e.target.value))}>
            {h.years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label>
          Metric
          <select value={retMetric} onChange={(e) => setRetMetric(e.target.value as "v" | "p")}>
            <option value="v">Value</option>
            <option value="p">% of (net sales + returns)</option>
          </select>
        </label>
      </div>
      <KpiGrid
        items={[
          { label: `Market Damage ${retYear}`, value: formatCompact(computed.d1.s), sub: `${formatPercent(computed.d1.nn ? computed.d1.s / computed.d1.nn : Number.NaN)} of (net sales + returns) · ${computed.cmLabel}`, tone: "neg" },
          { label: `Market Damage ${prevYear}`, value: formatCompact(computed.d0.s), sub: `${formatPercent(computed.d0.nn ? computed.d0.s / computed.d0.nn : Number.NaN)} of (net sales + returns) · ${computed.cmLabel}` },
          { label: `Market Expiry ${retYear}`, value: formatCompact(computed.e1.s), sub: `${formatPercent(computed.e1.nn ? computed.e1.s / computed.e1.nn : Number.NaN)} of (net sales + returns) · ${computed.cmLabel}`, tone: "neg" },
          { label: `Market Expiry ${prevYear}`, value: formatCompact(computed.e0.s), sub: `${formatPercent(computed.e0.nn ? computed.e0.s / computed.e0.nn : Number.NaN)} of (net sales + returns) · ${computed.cmLabel}` },
        ]}
      />
      <div className="grid">
        <div className="card">
          <h3>Market Damage — {retYear} (bars) vs {prevYear} (line)</h3>
          <ChartCanvas type="bar" data={computed.chartDmg} options={yOpt} pctTooltip={isPct} />
        </div>
        <div className="card">
          <h3>Market Expiry — {retYear} (bars) vs {prevYear} (line)</h3>
          <ChartCanvas type="bar" data={computed.chartExp} options={yOpt} pctTooltip={isPct} />
        </div>
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Damage + Expiry combined — {retYear} (bars) vs {prevYear} (line)</h3>
        <ChartCanvas type="bar" data={computed.chartComb} options={yOpt} pctTooltip={isPct} />
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Return reason code &amp; description <span className="note">— selected month range</span></h3>
        <DataTable
          columns={(n) => [
            { header: "Reason code | description", left: true, value: (a) => a.desc },
            { header: "Group", left: true, value: (a) => a.group },
            n("Return value", (a) => a.r, (x) => <span className="neg">{formatNumber(x)}</span>),
            n("Share %", (a) => (computed.reasonTotal ? a.r / computed.reasonTotal : Number.NaN), (x) => formatPercent(x)),
            { header: "Return qty (pcs)", value: (a) => a.q, render: (a) => (a.q ? formatNumber(a.q) : "–") },
          ]}
          rows={computed.reasonRows}
          rowKey={(r) => String(r.k)}
          searchable={false}
          defaultSortCol={2}
        />
      </div>
      <div className="grid">
        <div className="card">
          <h3>By brand</h3>
          <DataTable columns={retCols("Brand")} rows={computed.byBrand} rowKey={(r) => String(r.k)} searchText={(r) => r.name} defaultSortCol={2} limit={20} />
        </div>
        <div className="card">
          <h3>By channel</h3>
          <DataTable columns={retCols("Channel")} rows={computed.byCh} rowKey={(r) => String(r.k)} searchable={false} defaultSortCol={2} />
        </div>
      </div>
      <div className="grid">
        <div className="card">
          <h3>Top 15 items by returns</h3>
          <DataTable columns={retCols("Item")} rows={computed.byItem} rowKey={(r) => String(r.k)} searchable={false} defaultSortCol={2} />
        </div>
        <div className="card">
          <h3>Top 15 customers by returns</h3>
          <DataTable columns={retCols("Customer")} rows={computed.byCust} rowKey={(r) => String(r.k)} searchable={false} defaultSortCol={2} />
        </div>
      </div>
    </div>
  );
}

// ---------- 7. RETURN ALERTS ----------
export function ReturnAlertsTab({ sales, filters }: { sales: SalesData; filters: GlobalFilters }) {
  const h = useSalesHelpers(sales, filters);
  const [mode, setMode] = useState<"item" | "cust">("item");
  const [thr, setThr] = useState(20);
  const [minVal, setMinVal] = useState(2000);
  const [pick, setPick] = useState<{ k: number; m: number } | null>(null);

  const isItem = mode === "item";

  const { rows, repeatCount, totalFlagged, uniqueFlagged } = useMemo(() => {
    const cube = isItem ? sales.k2 : sales.k3;
    const pr = isItem ? h.p2 : h.p3;
    const ser = new Map<number, { n: number; r: number; g: number }[]>();
    for (const r of cube) {
      if (!pr(r)) continue;
      let s = ser.get(r[0]);
      if (!s) {
        s = Array.from({ length: h.nM }, () => ({ n: 0, r: 0, g: 0 }));
        ser.set(r[0], s);
      }
      s[r[1]].n += r[3];
      s[r[1]].r += r[4];
      s[r[1]].g += r[3] - r[4];
    }

    const out: {
      k: number;
      m: number;
      code: string;
      name: string;
      sub: string;
      R: number;
      avg: number;
      pct: number;
      nx: number;
      vs: number;
      nxr: number;
      flags: number;
    }[] = [];
    const cnt = new Map<number, number>();

    for (const [k, s] of ser) {
      const ac = s.filter((x) => x.g > 0);
      if (!ac.length) continue;
      const avg = ac.reduce((a, x) => a + x.g, 0) / ac.length;
      for (let m = 0; m < h.nM; m++) {
        if (!h.inRange(m) || !h.retMonths.has(m)) continue;
        const R = -s[m].r;
        if (R < minVal || R / avg < thr / 100) continue;
        const nx = m + 1 < h.nM ? s[m + 1] : null;
        const meta = isItem ? sales.items[k] : sales.custs[k];
        out.push({
          k,
          m,
          code: meta[0],
          name: meta[1],
          sub: isItem ? sales.dims.brand[sales.items[k][2]] ?? "" : h.chLabel(sales.custs[k][3]),
          R,
          avg,
          pct: R / avg,
          nx: nx ? nx.g : Number.NaN,
          vs: nx && avg ? nx.g / avg : Number.NaN,
          nxr: nx ? -nx.r : Number.NaN,
          flags: 0,
        });
        cnt.set(k, (cnt.get(k) ?? 0) + 1);
      }
    }
    for (const o of out) o.flags = cnt.get(o.k) ?? 0;

    return {
      rows: out,
      totalFlagged: out.reduce((s, o) => s + o.R, 0),
      uniqueFlagged: new Set(out.map((o) => o.k)).size,
      repeatCount: [...cnt.values()].filter((v) => v >= 2).length,
    };
  }, [sales, h, isItem, thr, minVal]);

  const cols = useMemo<TableColumn<(typeof rows)[number]>[]>(
    () => [
      { header: "Code", left: true, value: (a) => a.code },
      { header: isItem ? "Item" : "Customer", left: true, value: (a) => a.name },
      { header: isItem ? "Brand" : "Channel", left: true, value: (a) => a.sub },
      { header: "Return month", value: (a) => a.m, render: (a) => h.lab(a.m) },
      numCol("Returns (Dmg+Exp)", (a) => a.R, (x) => <span className="neg">{formatNumber(x)}</span>),
      numCol("Avg monthly sales (net + returns)", (a) => a.avg),
      numCol("Return ÷ avg sales", (a) => a.pct, (x) => <span className="warn">{formatPercent(x)}</span>),
      { header: "Next-month sales (net + returns)", value: (a) => a.nx, render: (a) => (Number.isFinite(a.nx) ? formatNumber(a.nx) : "n/a") },
      {
        header: "Next-month vs avg",
        value: (a) => a.vs,
        render: (a) => (Number.isFinite(a.vs) ? <span className={a.vs > 1.2 ? "warn" : undefined}>{(a.vs * 100).toFixed(0)}%</span> : "–"),
      },
      numCol("Next-month returns", (a) => a.nxr, (x) => (Number.isFinite(x) ? formatNumber(x) : "–")),
      { header: "# months flagged", value: (a) => a.flags },
    ],
    [isItem, h],
  );

  const drill = useMemo(() => {
    if (!pick) return null;
    const { k, m } = pick;
    const agg = (filterFn: (r: number[]) => boolean, keyFn: (r: number[]) => number) => {
      const mp = new Map<number, { r: number; q: number }>();
      for (const r of sales.k8) {
        if (!filterFn(r)) continue;
        const x = keyFn(r);
        const a = mp.get(x) ?? { r: 0, q: 0 };
        a.r += -r[3];
        a.q += -r[4];
        mp.set(x, a);
      }
      return [...mp.entries()].map(([x, a]) => ({
        x,
        name: isItem ? sales.custs[x][1] : sales.items[x][1],
        r: a.r,
        q: a.q,
      }));
    };
    const own = (r: number[]) => (isItem ? r[0] === k : r[1] === k);
    const kf = (r: number[]) => (isItem ? r[1] : r[0]);
    const meta = isItem ? sales.items[k] : sales.custs[k];
    return {
      title: `${meta[0]} — ${meta[1]} (return month ${h.lab(m)})`,
      monthList: agg((r) => own(r) && r[2] === m, kf),
      rangeList: agg((r) => own(r) && h.inRange(r[2]), kf),
    };
  }, [pick, sales, isItem, h]);

  return (
    <div>
      <div className="note">
        <b>How it works:</b> {isItem ? "for every item" : "for every customer"}, average monthly sales (net sales +
        returns) = mean of its active months (all loaded months). If Damaged+Expired returns in a month are ≥ the
        threshold % of that average and above the minimum value, it is flagged and we show next-month sales.{" "}
        <b>Click a row</b> to see {isItem ? "which customers returned that item" : "which items that customer returned"}.
        Return month must fall in the selected month range. Filters:{" "}
        {isItem ? "OP type, brand, item type" : "OP type, channel"}.
      </div>
      <div className="ctl">
        <label>
          View
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as "item" | "cust");
              setPick(null);
            }}
          >
            <option value="item">Item-wise</option>
            <option value="cust">Customer-wise</option>
          </select>
        </label>
        <label>
          Return ≥ % of avg monthly sales (net + returns)
          <input type="number" value={thr} onChange={(e) => setThr(Number(e.target.value))} />
        </label>
        <label>
          Min return value
          <input type="number" value={minVal} onChange={(e) => setMinVal(Number(e.target.value))} />
        </label>
      </div>
      <KpiGrid
        items={[
          { label: `Flagged ${isItem ? "item" : "customer"}-months`, value: formatNumber(rows.length) },
          { label: `${isItem ? "Items" : "Customers"} flagged`, value: formatNumber(uniqueFlagged) },
          { label: "Return value flagged", value: formatCompact(totalFlagged), sub: formatNumber(totalFlagged), tone: "neg" },
          { label: "Repeat flags (≥2 months)", value: formatNumber(repeatCount), sub: isItem ? "items" : "customers" },
        ]}
      />
      <div className="card" style={{ marginBottom: 14 }}>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => `${r.k}-${r.m}`}
          searchText={(r) => `${r.code} ${r.name}`}
          defaultSortCol={6}
          limit={400}
          footer="Drill-down uses return lines ≥ 100 value."
          onRowClick={(r) => setPick({ k: r.k, m: r.m })}
          isSelected={(r) => pick != null && pick.k === r.k && pick.m === r.m}
        />
      </div>
      <div className="card">
        <h3>{drill ? drill.title : "Select a row to drill down"}</h3>
        {drill && (
          <div className="grid" style={{ margin: 0 }}>
            <div>
              <b>{(isItem ? "Customers who returned this item in " : "Items this customer returned in ") + h.lab(pick!.m)}</b>
              <DataTable
                columns={(n) => [
                  { header: isItem ? "Customer" : "Item", left: true, value: (a) => a.name },
                  n("Returns", (a) => a.r, (x) => <span className="neg">{formatNumber(x)}</span>),
                  n("Qty (pcs)", (a) => a.q),
                ]}
                rows={drill.monthList}
                rowKey={(a) => String(a.x)}
                searchable={false}
                defaultSortCol={1}
                limit={25}
                maxHeight="380px"
              />
            </div>
            <div>
              <b>{(isItem ? "Customers returning this item — " : "Items returned by this customer — ") + "selected months"}</b>
              <DataTable
                columns={(n) => [
                  { header: isItem ? "Customer" : "Item", left: true, value: (a) => a.name },
                  n("Returns", (a) => a.r, (x) => <span className="neg">{formatNumber(x)}</span>),
                  n("Qty (pcs)", (a) => a.q),
                ]}
                rows={drill.rangeList}
                rowKey={(a) => String(a.x)}
                searchable={false}
                defaultSortCol={1}
                limit={25}
                maxHeight="380px"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
