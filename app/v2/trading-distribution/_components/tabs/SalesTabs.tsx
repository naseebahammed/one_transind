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

const OVERVIEW_YOY_OPTIONS: Record<string, unknown> = {
  plugins: {
    legend: { display: true, position: "top", labels: { boxWidth: 12, font: { size: 12 } } },
    tooltip: {
      callbacks: {
        label: (c: { dataset: { label?: string }; raw: unknown }) =>
          ` ${c.dataset.label ?? ""}: ${formatNumber(Number(c.raw))} QAR`,
      },
    },
  },
};

const OVERVIEW_TIMELINE_OPTIONS: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
    y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => `${v}%` } },
    x: { grid: { display: false } },
  },
};

const OVERVIEW_CHANNEL_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
};

const BRAND_CHART_OPTIONS: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) } },
    y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => `${v}%` } },
    x: { ticks: { maxRotation: 60, font: { size: 10 } } },
  },
};

const SALESMAN_TOP_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
};

const SALESMAN_SCATTER_OPTIONS: Record<string, unknown> = {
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
};

const RETURNS_Y_OPT_VALUE: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
    x: { grid: { display: false } },
  },
};

const RETURNS_Y_OPT_PCT: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => `${v}%` }, grid: { color: "#eef1f6" } },
    x: { grid: { display: false } },
  },
};

function useSalesHelpers(sales: SalesData, filters: GlobalFilters) {
  return useMemo(() => {
    const months = sales.months;
    const nM = months.length;
    const years = sales.years.map(Number);
    const partialSet = new Set(sales.partial ?? []);
    const qtyMonths = new Set(sales.qtyMonths);
    const retMonths = new Set(sales.retMonths);
    const retMask = new Uint8Array(nM);
    for (const m of sales.retMonths) {
      if (m >= 0 && m < nM) retMask[m] = 1;
    }

    const monthYear = new Int16Array(nM);
    const monthOfYear = new Uint8Array(nM);
    const ymKeyToIdx = new Map<number, number>();
    for (let i = 0; i < nM; i++) {
      const y = yearOfMonth(months, i);
      const mo = monthIndexOfMonth(months, i);
      monthYear[i] = y;
      monthOfYear[i] = mo;
      ymKeyToIdx.set(y * 12 + mo, i);
    }
    const indexForYm = (y: number, mo: number) => ymKeyToIdx.get(y * 12 + mo) ?? -1;
    const prevIdx = Array.from({ length: nM }, (_, i) => indexForYm(monthYear[i] - 1, monthOfYear[i]));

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
    for (let m = filters.from; m <= filters.to; m++) maxYear = Math.max(maxYear, monthYear[m]);
    const yoyCurMask = new Uint8Array(nM);
    const yoyPyMask = new Uint8Array(nM);
    let yoyCount = 0;
    for (let m = filters.from; m <= filters.to; m++) {
      if (monthYear[m] === maxYear && prevIdx[m] >= 0 && !partialSet.has(m)) {
        yoyCurMask[m] = 1;
        yoyPyMask[prevIdx[m]] = 1;
        yoyCount++;
      }
    }
    const yoyOk = yoyCount > 0;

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
        const m = monthCol === null ? -1 : r[monthCol];
        const inR = monthCol === null || (m >= filters.from && m <= filters.to);
        const isCy = withYoy && monthCol !== null && yoyCurMask[m] === 1;
        const isPy = withYoy && monthCol !== null && yoyPyMask[m] === 1;
        if (!inR && !isCy && !isPy) continue;

        const k = keyFn(r);
        let a = map.get(k);
        if (!a) {
          a = zeroAgg();
          map.set(k, a);
        }
        if (inR) {
          addAgg(a, r, offset);
          a.mths++;
          if (monthCol === null || retMask[m] === 1) a.nr += r[offset];
        }
        if (isCy) a.cy += r[offset];
        if (isPy) a.py += r[offset];
      }
      return map;
    }

    const yoy = (a: SalesAgg) => (yoyOk && a.py > 0 ? a.cy / a.py - 1 : Number.NaN);

    const commonCols = <T extends SalesAgg>(): TableColumn<T>[] => [
      numCol("Net sales", (a) => a.n),
      numCol("Returns (Dmg+Exp)", returnValue, (x) =>
        Number.isFinite(x) && x ? <span className="neg">{formatNumber(x)}</span> : formatNumber(x),
      ),
      numCol("Return %", returnPct, (x) => {
        if (!Number.isFinite(x)) return "–";
        const cls = x > 0.03 ? "t-red" : x > 0.022 ? "t-amb" : "t-grn";
        return <span className={`tag ${cls}`}>{formatPercent(x)}</span>;
      }),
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
      retMask,
      monthYear,
      monthOfYear,
      indexForYm,
      prevIdx,
      yoyCurMask,
      yoyPyMask,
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
  const [stmtMode, setStmtMode] = useState<"qar" | "pct">("qar");
  const [showOps, setShowOps] = useState<boolean>(false);

  const isCustomPeriod = filters.from !== 0 || filters.to !== h.nM - 1;
  const hasDimFilter =
    filters.op >= 0 || filters.ch >= 0 || filters.st >= 0 || filters.it >= 0 || filters.brand >= 0;

  useEffect(() => {
    const yrsInRange = [...new Set(h.rangeMonths.map((m) => yearOfMonth(h.months, m)))].sort((a, b) => a - b);
    setSelectedYears(yrsInRange.length ? yrsInRange : [...h.years]);
  }, [filters.from, filters.to, h.rangeMonths, h.months, h.years]);

  // Single pass over sales.k1 builds the monthly series, monthly OP split, and all 4 dimension breakdowns.
  const { monthMap, opMonthMap, breakdowns } = useMemo(() => {
    const mm = new Map<number, SalesAgg>();
    const opMm = new Map<string, number>();
    const chMap = new Map<number, SalesAgg>();
    const opMap = new Map<number, SalesAgg>();
    const stMap = new Map<number, SalesAgg>();
    const itMap = new Map<number, SalesAgg>();

    const accDim = (
      map: Map<number, SalesAgg>,
      key: number,
      r: number[],
      m: number,
      inR: boolean,
      isCy: boolean,
      isPy: boolean,
    ) => {
      let a = map.get(key);
      if (!a) {
        a = zeroAgg();
        map.set(key, a);
      }
      if (inR) {
        addAgg(a, r, 7);
        a.mths++;
        if (h.retMask[m] === 1) a.nr += r[7];
      }
      if (isCy) a.cy += r[7];
      if (isPy) a.py += r[7];
    };

    for (const r of sales.k1) {
      if (!h.p1(r)) continue;
      const m = r[0];
      let ma = mm.get(m);
      if (!ma) {
        ma = zeroAgg();
        mm.set(m, ma);
      }
      addAgg(ma, r, 7);
      if (h.retMask[m] === 1) ma.nr += r[7];
      const opKey = `${r[1]}:${m}`;
      opMm.set(opKey, (opMm.get(opKey) ?? 0) + r[7]);

      const inR = h.inRange(m);
      const isCy = h.yoyCurMask[m] === 1;
      const isPy = h.yoyPyMask[m] === 1;
      if (!inR && !isCy && !isPy) continue;
      accDim(chMap, r[2], r, m, inR, isCy, isPy);
      accDim(opMap, r[1], r, m, inR, isCy, isPy);
      accDim(stMap, r[3], r, m, inR, isCy, isPy);
      accDim(itMap, r[4], r, m, inR, isCy, isPy);
    }

    const finalize = (g: Map<number, SalesAgg>, labelFn: (k: number) => string) => {
      const totalNet = sumAggMap(g).n;
      const rows = [...g.entries()]
        .map(([k, a]) => ({ ...a, k, label: labelFn(k) }))
        .filter((a) => a.n || a.r);
      return { rows, totalNet };
    };

    return {
      monthMap: mm,
      opMonthMap: opMm,
      breakdowns: {
        ch: finalize(chMap, h.chLabel),
        op: finalize(opMap, h.opLabel),
        st: finalize(stMap, (k) => sales.dims.st[k] ?? ""),
        it: finalize(itMap, (k) => sales.dims.it[k] ?? ""),
      },
    };
  }, [sales.k1, sales.dims, h]);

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
      ? [...new Set(h.rangeMonths.map((m) => h.monthOfYear[m]))].sort((a, b) => a - b)
      : MONTH_NAMES.map((_, idx) => idx);
    const rangeYears = isCustomPeriod ? new Set(h.rangeMonths.map((m) => h.monthYear[m])) : null;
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
          const i = h.indexForYm(y, k);
          if (i >= 0 && monthMap.has(i)) {
            if (rangeYears && !h.inRange(i) && rangeYears.has(y)) return null;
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
        const i = h.indexForYm(y, k);
        if (i >= 0 && monthMap.has(i)) {
          ys[y] = { ...monthMap.get(i)!, i };
        } else if (liveExtraMonth && liveExtraMonth.year === y && liveExtraMonth.monthIdx === k) {
          ys[y] = { ...liveExtraMonth.agg, i: -1 };
        }
      }
      return { idx: k, name, ys };
    });
  }, [h, monthMap, liveExtraMonth]);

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

  const periodKpis = useMemo(() => {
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
    const rPct = returnPct(K);
    const yoyVal = commonCount && py > 0 ? cy / py - 1 : Number.NaN;
    return [
      { label: `Net sales (${rangeLabel})`, value: `${formatCompact(K.n)} QAR`, sub: `${formatNumber(K.n)} QAR` },
      {
        label: "YoY sales growth",
        value: Number.isFinite(yoyVal) ? <SignedPercent value={yoyVal} /> : "–",
        sub:
          Number.isFinite(yoyVal)
            ? `vs prior yr (${commonCount} full mo)`
            : "no prior year to compare",
      },
      {
        label: "Gross profit",
        value: `${formatCompact(K.n - K.c)} QAR`,
        sub: `GP margin ${formatPercent(grossMarginPct(K))}`,
        tone: "pos" as const,
      },
      {
        label: "Returns (Dmg + Exp)",
        value: `${formatCompact(returnValue(K))} QAR`,
        sub: formatNumber(returnValue(K)),
        tone: "neg" as const,
      },
      {
        label: "Return % of gross",
        value: formatPercent(rPct),
        sub: "returns ÷ (net + returns)",
        tone: (Number.isFinite(rPct) && rPct > 0.025 ? "warn" : "pos") as "warn" | "pos",
      },
      {
        label: "Cost of sales",
        value: `${formatCompact(K.c)} QAR`,
        sub: `${K.n > 0 ? formatPercent(K.c / K.n) : "–"} of net sales`,
      },
    ];
  }, [h, monthMap, filters.from, filters.to]);

  const liveMtd = useMemo(() => {
    if (!currentMonth || hasDimFilter) return null;
    const monthName = `${MONTH_NAMES[Number(currentMonth.month.slice(5, 7)) - 1]}-${currentMonth.month.slice(2, 4)}`;
    const retAbs = Math.abs(currentMonth.dmgExpReturns);
    const retDenom = currentMonth.netSales + retAbs;
    const gpVal = currentMonth.netSales - currentMonth.cost;
    const yoySameDays =
      currentMonth.lastYearSameDaysSales > 0
        ? currentMonth.netSales / currentMonth.lastYearSameDaysSales - 1
        : Number.NaN;
    return {
      monthName,
      lastDate: formatDmy(currentMonth.lastDate),
      net: currentMonth.netSales,
      budget: currentMonth.budget,
      ach: currentMonth.budget > 0 ? currentMonth.netSales / currentMonth.budget : Number.NaN,
      gp: gpVal,
      gpPct: currentMonth.netSales > 0 ? gpVal / currentMonth.netSales : Number.NaN,
      retAbs,
      retPct: retDenom > 0 ? retAbs / retDenom : Number.NaN,
      yoy: yoySameDays,
    };
  }, [currentMonth, hasDimFilter]);

  const stmtMonths = useMemo(() => h.rangeMonths.slice(-12), [h.rangeMonths]);

  const stmtTotals = useMemo(() => {
    let net = 0;
    let ret = 0;
    let cost = 0;
    let nr = 0;
    for (const m of stmtMonths) {
      const a = monthMap.get(m);
      if (!a) continue;
      net += a.n;
      ret += a.r;
      cost += a.c;
      nr += a.nr;
    }
    const gp = net - cost;
    const retAbs = -ret;
    const retDenom = nr - ret;
    return {
      net,
      ret,
      retAbs,
      cost,
      gp,
      gpPct: net > 0 ? gp / net : Number.NaN,
      retPct: retDenom > 0 ? retAbs / retDenom : Number.NaN,
    };
  }, [stmtMonths, monthMap]);

  const fmtStmtCell = (val: number, mSales: number) => {
    if (stmtMode === "pct") return mSales > 0 ? `${((val / mSales) * 100).toFixed(1)}%` : "–";
    return val ? formatNumber(val) : "–";
  };

  return (
    <div>
      {liveMtd && (
        <div className="v2td-mtd-strip">
          <div>
            <span className="v2td-dot" style={{ marginRight: 6 }} />
            <b>{liveMtd.monthName} MTD (Live)</b>
            <span style={{ color: "var(--mut)", marginLeft: 6 }}>to {liveMtd.lastDate}</span>
          </div>
          <div className="v2td-mtd-metrics">
            <span>
              Net sales: <b>{formatCompact(liveMtd.net)} QAR</b>
            </span>
            {liveMtd.budget > 0 && (
              <span>
                Budget: <b>{formatCompact(liveMtd.budget)}</b> ({formatPercent(liveMtd.ach)})
              </span>
            )}
            <span>
              GP: <b className="pos">{formatCompact(liveMtd.gp)} ({formatPercent(liveMtd.gpPct)})</b>
            </span>
            <span>
              Returns: <b className="neg">{formatCompact(liveMtd.retAbs)} ({formatPercent(liveMtd.retPct)})</b>
            </span>
            {Number.isFinite(liveMtd.yoy) && (
              <span>
                YoY: <b><SignedPercent value={liveMtd.yoy} /></b>
              </span>
            )}
          </div>
        </div>
      )}

      <KpiGrid items={periodKpis} />

      <div className="grid">
        <div className="card">
          <h3>Net sales by month — 3-year comparison</h3>
          <div className="chips" role="group" aria-label="Year legend filter">
            <button
              type="button"
              className={`preset-btn ${allYearsSelected ? "on" : ""}`}
              onClick={() => setSelectedYears([...h.years])}
            >
              All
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
                    gap: 5,
                  }}
                >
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
          </div>
          <ChartCanvas type={yMode} data={yoyChartData} options={OVERVIEW_YOY_OPTIONS} />
        </div>

        <div className="card">
          <h3>Net sales by channel</h3>
          <ChartCanvas type="bar" data={channelChartData} options={OVERVIEW_CHANNEL_OPTIONS} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="v2td-card-head">
          <h3>
            Monthly sales &amp; margin statement
            <span className="note" style={{ fontWeight: 400, marginLeft: 8 }}>
              {stmtMonths.length > 0
                ? `${h.lab(stmtMonths[0])} – ${h.lab(stmtMonths[stmtMonths.length - 1])}`
                : ""}{" "}
              · {stmtMode === "qar" ? "Amounts in QAR" : "Common-size (% of monthly net sales)"}
            </span>
          </h3>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className={`b ${stmtMode === "qar" ? "on" : ""}`}
              onClick={() => setStmtMode("qar")}
            >
              QAR
            </button>
            <button
              type="button"
              className={`b ${stmtMode === "pct" ? "on" : ""}`}
              onClick={() => setStmtMode("pct")}
            >
              % of sales
            </button>
          </div>
        </div>
        <div className="tw">
          <table className="v2td-cfo">
            <thead>
              <tr>
                <th className="l">Line item</th>
                {stmtMonths.map((m) => (
                  <th key={m}>{h.lab(m)}</th>
                ))}
                <th>Total</th>
                <th>% Sales</th>
              </tr>
            </thead>
            <tbody>
              <tr className="v2td-sec-row">
                <td className="l" colSpan={stmtMonths.length + 3}>
                  Revenue &amp; Returns
                </td>
              </tr>
              <tr>
                <td className="l">
                  <button
                    type="button"
                    className="v2td-inline-toggle"
                    onClick={() => setShowOps((v) => !v)}
                  >
                    <span className="v2td-tree-arrow" aria-hidden="true">
                      {showOps ? "▾" : "▸"}
                    </span>
                    Net sales
                  </button>
                </td>
                {stmtMonths.map((m) => {
                  const a = monthMap.get(m);
                  const v = a?.n ?? 0;
                  return <td key={m}>{fmtStmtCell(v, v)}</td>;
                })}
                <td>{fmtStmtCell(stmtTotals.net, stmtTotals.net)}</td>
                <td style={{ color: "var(--mut)" }}>{stmtTotals.net > 0 ? "100.0%" : "–"}</td>
              </tr>
              {showOps &&
                breakdowns.op.rows.map((opRow) => {
                  const rowTot = stmtMonths.reduce((acc, m) => acc + (opMonthMap.get(`${opRow.k}:${m}`) ?? 0), 0);
                  return (
                    <tr key={opRow.k}>
                      <td className="l" style={{ paddingLeft: 24, color: "var(--mut)" }}>
                        {opRow.label}
                      </td>
                      {stmtMonths.map((m) => {
                        const v = opMonthMap.get(`${opRow.k}:${m}`) ?? 0;
                        const ms = monthMap.get(m)?.n ?? 0;
                        return <td key={m}>{fmtStmtCell(v, ms)}</td>;
                      })}
                      <td>{fmtStmtCell(rowTot, stmtTotals.net)}</td>
                      <td style={{ color: "var(--mut)" }}>
                        {stmtTotals.net > 0 ? `${((rowTot / stmtTotals.net) * 100).toFixed(1)}%` : "–"}
                      </td>
                    </tr>
                  );
                })}
              <tr>
                <td className="l">Returns (Damaged + Expired)</td>
                {stmtMonths.map((m) => {
                  const a = monthMap.get(m);
                  const v = a && h.retMonths.has(m) ? a.r : 0;
                  return (
                    <td key={m} className={v < 0 ? "neg" : undefined}>
                      {h.retMonths.has(m) ? fmtStmtCell(v, a?.n ?? 0) : "–"}
                    </td>
                  );
                })}
                <td className={stmtTotals.ret < 0 ? "neg" : undefined}>
                  {fmtStmtCell(stmtTotals.ret, stmtTotals.net)}
                </td>
                <td style={{ color: "var(--mut)" }}>
                  {stmtTotals.net > 0 ? `${((stmtTotals.retAbs / stmtTotals.net) * 100).toFixed(1)}%` : "–"}
                </td>
              </tr>
              <tr className="v2td-ratio-row">
                <td className="l">Return % of gross</td>
                {stmtMonths.map((m) => {
                  const a = monthMap.get(m);
                  const p = a && h.retMonths.has(m) ? returnPct(a) : Number.NaN;
                  return <td key={m}>{Number.isFinite(p) ? formatPercent(p) : "–"}</td>;
                })}
                <td>{Number.isFinite(stmtTotals.retPct) ? formatPercent(stmtTotals.retPct) : "–"}</td>
                <td>–</td>
              </tr>
              <tr className="v2td-sec-row">
                <td className="l" colSpan={stmtMonths.length + 3}>
                  Cost &amp; Gross Margin
                </td>
              </tr>
              <tr>
                <td className="l">Cost of sales</td>
                {stmtMonths.map((m) => {
                  const a = monthMap.get(m);
                  const v = a ? -a.c : 0;
                  return (
                    <td key={m} className={v < 0 ? "neg" : undefined}>
                      {fmtStmtCell(v, a?.n ?? 0)}
                    </td>
                  );
                })}
                <td className={stmtTotals.cost > 0 ? "neg" : undefined}>
                  {fmtStmtCell(-stmtTotals.cost, stmtTotals.net)}
                </td>
                <td style={{ color: "var(--mut)" }}>
                  {stmtTotals.net > 0 ? `${((stmtTotals.cost / stmtTotals.net) * 100).toFixed(1)}%` : "–"}
                </td>
              </tr>
              <tr className="v2td-final-row">
                <td className="l">Gross profit</td>
                {stmtMonths.map((m) => {
                  const a = monthMap.get(m);
                  const v = a ? a.n - a.c : 0;
                  return (
                    <td key={m} className={v < 0 ? "neg" : v > 0 ? "pos" : undefined}>
                      {fmtStmtCell(v, a?.n ?? 0)}
                    </td>
                  );
                })}
                <td className={stmtTotals.gp < 0 ? "neg" : "pos"}>
                  {fmtStmtCell(stmtTotals.gp, stmtTotals.net)}
                </td>
                <td style={{ color: "var(--mut)" }}>
                  {Number.isFinite(stmtTotals.gpPct) ? formatPercent(stmtTotals.gpPct) : "–"}
                </td>
              </tr>
              <tr className="v2td-ratio-row">
                <td className="l">Gross margin %</td>
                {stmtMonths.map((m) => {
                  const a = monthMap.get(m);
                  const p = a ? grossMarginPct(a) : Number.NaN;
                  return <td key={m}>{Number.isFinite(p) ? formatPercent(p) : "–"}</td>;
                })}
                <td>{Number.isFinite(stmtTotals.gpPct) ? formatPercent(stmtTotals.gpPct) : "–"}</td>
                <td>–</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>Net sales, returns &amp; return % — selected months</h3>
          <ChartCanvas type="bar" data={timelineData} options={OVERVIEW_TIMELINE_OPTIONS} />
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
          <h3 style={{ marginTop: 14 }}>By sale type</h3>
          <DataTable columns={breakdownCols(breakdowns.st.totalNet)} rows={breakdowns.st.rows} rowKey={(r) => String(r.k)} searchable={false} defaultSortCol={1} />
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

  // Single pass over sales.k1 builds brand aggregates and brand x month heatmap cells.
  const { rows, totalNet, top15, heatCols, heatRows } = useMemo(() => {
    const brandCount = sales.dims.brand.length;
    const g = new Map<number, SalesAgg>();
    const heatMatrix = new Float64Array(brandCount * h.nM);

    for (const r of sales.k1) {
      if (!h.p1(r)) continue;
      const m = r[0];
      const inR = h.inRange(m);
      const isCy = h.yoyCurMask[m] === 1;
      const isPy = h.yoyPyMask[m] === 1;
      if (!inR && !isCy && !isPy) continue;

      const bk = r[5];
      let a = g.get(bk);
      if (!a) {
        a = zeroAgg();
        g.set(bk, a);
      }
      if (inR) {
        addAgg(a, r, 7);
        a.mths++;
        if (h.retMask[m] === 1) a.nr += r[7];
        if (bk >= 0 && bk < brandCount && m >= 0 && m < h.nM) {
          heatMatrix[bk * h.nM + m] += r[7];
        }
      }
      if (isCy) a.cy += r[7];
      if (isPy) a.py += r[7];
    }

    const total = sumAggMap(g).n;
    const list = [...g.entries()]
      .map(([k, a]) => ({ ...a, k, name: sales.dims.brand[k] ?? "" }))
      .filter((a) => a.n || a.r);
    const sorted = list.slice().sort((a, b) => b.n - a.n);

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
        ...descMonths.map((m) => (a.k >= 0 && a.k < brandCount && m >= 0 && m < h.nM ? heatMatrix[a.k * h.nM + m] : 0)),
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
        <ChartCanvas type="bar" data={chartData} tall options={BRAND_CHART_OPTIONS} />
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
  }, [sales.k2, sales.items, sales.dims.brand, sales.dims.it, h]);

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
  }, [sales.k3, sales.custs, h]);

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

  // Single pass over sales.k4 builds salesman totals, active stats, and monthly heatmap cells.
  const { rows, total, activeCount, avgNet, avgRet, heatRows } = useMemo(() => {
    const g = new Map<number, SalesAgg>();
    const act = new Map<number, { nc: number; ns: number; n: number; op: Map<number, number> }>();
    const monthCell = new Map<number, number>();

    for (const r of sales.k4) {
      if (!pred(r)) continue;
      const m = r[1];
      const inR = h.inRange(m);
      const isCy = h.yoyCurMask[m] === 1;
      const isPy = h.yoyPyMask[m] === 1;
      if (!inR && !isCy && !isPy) continue;

      const sk = r[0];
      let agg = g.get(sk);
      if (!agg) {
        agg = zeroAgg();
        g.set(sk, agg);
      }
      if (inR) {
        addAgg(agg, r, 3);
        agg.mths++;
        if (h.retMask[m] === 1) agg.nr += r[3];

        let a = act.get(sk);
        if (!a) {
          a = { nc: 0, ns: 0, n: 0, op: new Map() };
          act.set(sk, a);
        }
        if (r[3] > 0) {
          a.nc += r[8];
          a.ns += r[9];
          a.n++;
        }
        a.op.set(r[2], (a.op.get(r[2]) ?? 0) + r[3]);
        const cellKey = sk * h.nM + m;
        monthCell.set(cellKey, (monthCell.get(cellKey) ?? 0) + r[3]);
      }
      if (isCy) agg.cy += r[3];
      if (isPy) agg.py += r[3];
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
      values: descMonths.map((m) => monthCell.get(a.k * h.nM + m) ?? 0),
    }));

    return {
      rows: list,
      total: T,
      activeCount: active.length,
      avgNet: avgN,
      avgRet: returnPct(T),
      heatRows: hRows,
    };
  }, [sales.k4, sales.smen, h, pred]);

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
          <ChartCanvas type="bar" data={topChartData} tall options={SALESMAN_TOP_OPTIONS} />
        </div>
        <div className="card">
          <h3>Net sales vs return % (each dot = salesman)</h3>
          <ChartCanvas type="scatter" data={scatterData} tall options={SALESMAN_SCATTER_OPTIONS} />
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

  // 1) Reason, item, and customer return breakdowns do not depend on retYear or retMetric.
  const detailTables = useMemo(() => {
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

    return { reasonRows, reasonTotal, byItem, byCust };
  }, [sales.k6, sales.rdl, sales.rgs, sales.k2, sales.items, sales.k3, sales.custs, filters.op, filters.ch, h]);

  // 2) Single pass over sales.k1 computes cur/prev year monthly series plus brand & channel return tables.
  const k1Agg = useMemo(() => {
    const curDmg = new Float64Array(12);
    const curExp = new Float64Array(12);
    const curNet = new Float64Array(12);
    const prvDmg = new Float64Array(12);
    const prvExp = new Float64Array(12);
    const prvNet = new Float64Array(12);
    const brandMap = new Map<number, SalesAgg>();
    const chMap = new Map<number, SalesAgg>();

    const addMap = (map: Map<number, SalesAgg>, key: number, r: number[], m: number) => {
      let a = map.get(key);
      if (!a) {
        a = zeroAgg();
        map.set(key, a);
      }
      addAgg(a, r, 7);
      a.mths++;
      if (h.retMask[m] === 1) a.nr += r[7];
    };

    for (const r of sales.k1) {
      if (!h.p1(r)) continue;
      const m = r[0];
      const yr = h.monthYear[m];
      if (yr === retYear) {
        const k = h.monthOfYear[m];
        curNet[k] += r[7];
        if (r[6] === 1) curDmg[k] += -r[8];
        else if (r[6] === 2) curExp[k] += -r[8];
      } else if (yr === prevYear) {
        const k = h.monthOfYear[m];
        prvNet[k] += r[7];
        if (r[6] === 1) prvDmg[k] += -r[8];
        else if (r[6] === 2) prvExp[k] += -r[8];
      }
      if (h.inRange(m)) {
        addMap(brandMap, r[5], r, m);
        addMap(chMap, r[2], r, m);
      }
    }

    const hasCur = MONTH_NAMES.map((_, k) => {
      const i = h.indexForYm(retYear, k);
      return i >= 0 && h.retMask[i] === 1;
    });
    const hasPrv = MONTH_NAMES.map((_, k) => {
      const i = h.indexForYm(prevYear, k);
      return i >= 0 && h.retMask[i] === 1;
    });
    const okM = MONTH_NAMES.map((_, k) => {
      const i = h.indexForYm(retYear, k);
      return hasCur[k] && hasPrv[k] && !h.partialSet.has(i);
    });
    const cm = MONTH_NAMES.filter((_, k) => okM[k]);
    const cmLabel = cm.length ? `${cm[0]}–${cm[cm.length - 1]} (same months)` : "no common months";

    const sumCommon = (retArr: Float64Array, netArr: Float64Array, dmgArr: Float64Array, expArr: Float64Array) => {
      let s = 0;
      let nn = 0;
      for (let k = 0; k < 12; k++) {
        if (okM[k]) {
          s += retArr[k];
          nn += netArr[k] + dmgArr[k] + expArr[k];
        }
      }
      return { s, nn };
    };

    const byBrand = [...brandMap.entries()]
      .map(([k, a]) => ({ ...a, k, name: sales.dims.brand[k] ?? "" }))
      .filter((a) => a.r < 0);
    const byCh = [...chMap.entries()]
      .map(([k, a]) => ({ ...a, k, name: h.chLabel(k) }))
      .filter((a) => a.r < 0);

    return {
      curDmg,
      curExp,
      curNet,
      prvDmg,
      prvExp,
      prvNet,
      hasCur,
      hasPrv,
      cmLabel,
      d1: sumCommon(curDmg, curNet, curDmg, curExp),
      e1: sumCommon(curExp, curNet, curDmg, curExp),
      d0: sumCommon(prvDmg, prvNet, prvDmg, prvExp),
      e0: sumCommon(prvExp, prvNet, prvDmg, prvExp),
      byBrand,
      byCh,
    };
  }, [sales.k1, sales.dims.brand, h, retYear, prevYear]);

  // 3) Switching Value <-> % only re-maps the 12-month arrays with zero cube scans.
  const charts = useMemo(() => {
    const buildSeries = (
      hasArr: boolean[],
      netArr: Float64Array,
      dmgArr: Float64Array,
      expArr: Float64Array,
      kind: "dmg" | "exp" | "comb",
    ) =>
      MONTH_NAMES.map((_, k) => {
        if (!hasArr[k]) return null;
        const val = kind === "dmg" ? dmgArr[k] : kind === "exp" ? expArr[k] : dmgArr[k] + expArr[k];
        if (retMetric === "v") return val;
        const denom = netArr[k] + dmgArr[k] + expArr[k];
        return denom > 0 ? (val / denom) * 100 : null;
      });

    return {
      chartDmg: {
        labels: [...MONTH_NAMES],
        datasets: [
          { label: String(retYear), backgroundColor: "#d64545", data: buildSeries(k1Agg.hasCur, k1Agg.curNet, k1Agg.curDmg, k1Agg.curExp, "dmg") },
          { type: "line", label: String(prevYear), borderColor: "#14213d", backgroundColor: "#14213d", borderDash: [5, 4], pointRadius: 4, spanGaps: false, data: buildSeries(k1Agg.hasPrv, k1Agg.prvNet, k1Agg.prvDmg, k1Agg.prvExp, "dmg") },
        ],
      },
      chartExp: {
        labels: [...MONTH_NAMES],
        datasets: [
          { label: String(retYear), backgroundColor: "#e19a1a", data: buildSeries(k1Agg.hasCur, k1Agg.curNet, k1Agg.curDmg, k1Agg.curExp, "exp") },
          { type: "line", label: String(prevYear), borderColor: "#14213d", backgroundColor: "#14213d", borderDash: [5, 4], pointRadius: 4, spanGaps: false, data: buildSeries(k1Agg.hasPrv, k1Agg.prvNet, k1Agg.prvDmg, k1Agg.prvExp, "exp") },
        ],
      },
      chartComb: {
        labels: [...MONTH_NAMES],
        datasets: [
          { label: String(retYear), backgroundColor: "#8e5bd0", data: buildSeries(k1Agg.hasCur, k1Agg.curNet, k1Agg.curDmg, k1Agg.curExp, "comb") },
          { type: "line", label: String(prevYear), borderColor: "#14213d", backgroundColor: "#14213d", borderDash: [5, 4], pointRadius: 4, spanGaps: false, data: buildSeries(k1Agg.hasPrv, k1Agg.prvNet, k1Agg.prvDmg, k1Agg.prvExp, "comb") },
        ],
      },
    };
  }, [k1Agg, retYear, prevYear, retMetric]);

  const computed = { ...detailTables, ...k1Agg, ...charts };

  const isPct = retMetric === "p";
  const yOpt = isPct ? RETURNS_Y_OPT_PCT : RETURNS_Y_OPT_VALUE;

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

  // Build per-entity monthly series once per cube/filter change so editing thr/minVal never rescans 100k+ rows.
  const entitySeries = useMemo(() => {
    const cube = isItem ? sales.k2 : sales.k3;
    const pr = isItem ? h.p2 : h.p3;
    const nM = h.nM;
    const ser = new Map<number, { r: Float64Array; g: Float64Array }>();
    for (const row of cube) {
      if (!pr(row)) continue;
      const k = row[0];
      let s = ser.get(k);
      if (!s) {
        s = { r: new Float64Array(nM), g: new Float64Array(nM) };
        ser.set(k, s);
      }
      const m = row[1];
      s.r[m] += row[4];
      s.g[m] += row[3] - row[4];
    }

    const entries: { k: number; avg: number; r: Float64Array; g: Float64Array }[] = [];
    for (const [k, s] of ser) {
      let sumG = 0;
      let activeMonths = 0;
      for (let m = 0; m < nM; m++) {
        if (s.g[m] > 0) {
          sumG += s.g[m];
          activeMonths++;
        }
      }
      if (activeMonths > 0) {
        entries.push({ k, avg: sumG / activeMonths, r: s.r, g: s.g });
      }
    }
    return entries;
  }, [sales.k2, sales.k3, h, isItem]);

  const { rows, repeatCount, totalFlagged, uniqueFlagged } = useMemo(() => {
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
    const thrRatio = thr / 100;

    for (const entry of entitySeries) {
      const { k, avg, r, g } = entry;
      for (let m = 0; m < h.nM; m++) {
        if (!h.inRange(m) || h.retMask[m] !== 1) continue;
        const R = -r[m];
        if (R < minVal || R / avg < thrRatio) continue;
        const hasNx = m + 1 < h.nM;
        const nxG = hasNx ? g[m + 1] : Number.NaN;
        const nxR = hasNx ? -r[m + 1] : Number.NaN;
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
          nx: nxG,
          vs: hasNx && avg ? nxG / avg : Number.NaN,
          nxr: nxR,
          flags: 0,
        });
        cnt.set(k, (cnt.get(k) ?? 0) + 1);
      }
    }
    for (const o of out) o.flags = cnt.get(o.k) ?? 0;

    return {
      rows: out,
      totalFlagged: out.reduce((s, o) => s + o.R, 0),
      uniqueFlagged: cnt.size,
      repeatCount: [...cnt.values()].filter((v) => v >= 2).length,
    };
  }, [entitySeries, sales.items, sales.custs, sales.dims.brand, h, isItem, thr, minVal]);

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
