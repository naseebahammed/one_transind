"use client";

import { useMemo, useState } from "react";
import {
  MONTH_NAMES,
  PALETTE,
  accountLabel,
  formatCompact,
  formatDmy,
  formatNumber,
  formatPercent,
  yearColor,
} from "../../_lib/format";
import type { FinData, SalesData, SupplierPayablesData } from "../../_lib/types";
import { ChartCanvas } from "../ChartCanvas";
import { DataTable, numCol, type TableColumn } from "../DataTable";
import { AchievementBadge, KpiGrid, SignedPercent } from "../KpiGrid";

function VarianceCell({ value }: { value: number }) {
  if (!Number.isFinite(value) || value === 0) return <>{formatNumber(value)}</>;
  return <span className={value < 0 ? "neg" : "pos"}>{formatNumber(value)}</span>;
}

const BUDGET_SALES_OPTIONS: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) } },
    y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => `${v}%` } },
    x: { grid: { display: false } },
  },
};

const BUDGET_OI_OPTIONS: Record<string, unknown> = {
  scales: { y: { ticks: { callback: (v: number) => formatCompact(v) } }, x: { stacked: true, grid: { display: false } } },
};

const BUDGET_ACH_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c: { raw: number }) => ` ${Number(c.raw).toFixed(0)}% of budget` } },
  },
  scales: { x: { ticks: { callback: (v: number) => `${v}%` } }, y: { grid: { display: false } } },
};

const BUDGET_GP_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  scales: { x: { stacked: true, ticks: { callback: (v: number) => formatCompact(v) } }, y: { stacked: true, grid: { display: false } } },
};

const OI_MONTHLY_OPTIONS: Record<string, unknown> = {
  scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v: number) => formatCompact(v) } } },
};

const OI_TOP_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  scales: { x: { stacked: true, ticks: { callback: (v: number) => formatCompact(v) } }, y: { stacked: true, grid: { display: false } } },
};

const REBATES_YEAR_OPTIONS: Record<string, unknown> = {
  scales: {
    x: { stacked: true, grid: { display: false } },
    y: { stacked: true, ticks: { callback: (v: number) => formatCompact(v) } },
    y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => `${v}%` } },
  },
};

const REBATES_TOP_OPTIONS: Record<string, unknown> = {
  scales: { y: { ticks: { callback: (v: number) => formatCompact(v) } }, x: { ticks: { maxRotation: 55, font: { size: 10 } } } },
};

const PAYABLES_BUCKET_OPTIONS: Record<string, unknown> = {
  plugins: { legend: { display: false } },
};

const PAYABLES_TOP_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  plugins: { legend: { display: false } },
  scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
};

// ---------- 9. BUDGET VS ACTUAL ----------
const sum = <T,>(list: T[], key: keyof T) => list.reduce((t, r) => t + Number(r[key]), 0);
export function BudgetTab({ fin, sales }: { fin: FinData; sales: SalesData }) {
  const oiLastM = Number(fin.oiLast.slice(5, 7)) || 10;
  const [fromM, setFromM] = useState(0);
  const [toM, setToM] = useState(Math.max(0, oiLastM - 1));
  const [mgr, setMgr] = useState("");
  const [pick, setPick] = useState<string | null>(null);

  const managers = useMemo(
    () => [...new Set(fin.brandBudget.map((x) => x.mgr).filter(Boolean))].sort(),
    [fin.brandBudget],
  );

  const { rows, totals, monthlyCharts } = useMemo(() => {
    const map = new Map<
      string,
      {
        b: string;
        mgr: string;
        sB: number;
        cB: number;
        sA: number;
        cA: number;
        lastYear: number;
        oB: number;
        oCN: number;
        oFOC: number;
        oOth: number;
      }
    >();
    const get = (b: string) => {
      let a = map.get(b);
      if (!a) {
        a = { b, mgr: "", sB: 0, cB: 0, sA: 0, cA: 0, lastYear: 0, oB: 0, oCN: 0, oFOC: 0, oOth: 0 };
        map.set(b, a);
      }
      return a;
    };
    const inR = (i: number) => i >= fromM && i <= toM;

    for (const x of fin.brandBudget) {
      const a = get(x.b);
      a.mgr = x.mgr;
      for (let i = fromM; i <= toM; i++) {
        a.sB += x.s[i] ?? 0;
        a.cB += x.c[i] ?? 0;
      }
    }
    for (const r of fin.act) {
      if (!inR(r[1] - 1)) continue;
      if (r[0] === 2025) get(r[2]).lastYear += r[3];
      else if (r[0] === 2026) {
        const a = get(r[2]);
        a.sA += r[3];
        a.cA += r[4];
      }
    }
    for (const x of fin.oib) {
      const a = get(x.b);
      for (let i = fromM; i <= toM; i++) a.oB += x.m[i] ?? 0;
    }
    for (const r of fin.oi) {
      if (r[0] !== 2026 || !inR(r[1] - 1)) continue;
      const a = get(r[2]);
      if (r[3] === "6105") a.oCN += r[4];
      else if (r[3] === "6108") a.oFOC += r[4];
      else a.oOth += r[4];
    }

    const list = [...map.values()]
      .filter((a) => !mgr || a.mgr === mgr)
      .map((a) => ({
        ...a,
        oA: a.oCN + a.oFOC + a.oOth,
        gB: a.sB - a.cB,
        gA: a.sA - a.cA,
        ach: a.sB ? a.sA / a.sB : Number.NaN,
        // Existing = sold last year and budgeted; new = budgeted but not sold last year; discontinued = sold last year, no budget.
        status: a.sB > 0 ? (a.lastYear > 0 ? "Existing" : "New") : a.lastYear > 0 ? "Discontinued" : "Other",
      }));

    const T = list.reduce(
      (t, a) => {
        t.sB += a.sB;
        t.cB += a.cB;
        t.sA += a.sA;
        t.cA += a.cA;
        t.oB += a.oB;
        t.oCN += a.oCN;
        t.oFOC += a.oFOC;
        t.oOth += a.oOth;
        t.oA += a.oA;
        t.gB += a.gB;
        t.gA += a.gA;
        return t;
      },
      { sB: 0, cB: 0, sA: 0, cA: 0, oB: 0, oCN: 0, oFOC: 0, oOth: 0, oA: 0, gB: 0, gA: 0 },
    );

    const bset = new Set(list.map((a) => a.b));
    const mB = new Array<number>(12).fill(0);
    const mA = new Array<number>(12).fill(0);
    const oB = new Array<number>(12).fill(0);
    const oC = new Array<number>(12).fill(0);
    const oF = new Array<number>(12).fill(0);

    for (const x of fin.brandBudget) {
      if (bset.has(x.b)) for (let i = 0; i < 12; i++) mB[i] += x.s[i] ?? 0;
    }
    let maxActMonth = 0;
    for (const r of fin.act) {
      if (r[0] === 2026 && bset.has(r[2])) {
        mA[r[1] - 1] += r[3];
        if (r[1] > maxActMonth) maxActMonth = r[1];
      }
    }
    for (const x of fin.oib) {
      if (bset.has(x.b)) for (let i = 0; i < 12; i++) oB[i] += x.m[i] ?? 0;
    }
    for (const r of fin.oi) {
      if (r[0] === 2026 && bset.has(r[2])) {
        if (r[3] === "6105") oC[r[1] - 1] += r[4];
        else if (r[3] === "6108") oF[r[1] - 1] += r[4];
      }
    }

    const topBudget = list.filter((a) => a.sB > 0).sort((a, b) => b.sB - a.sB).slice(0, 15);
    const topGp = list.slice().sort((a, b) => b.gA - a.gA).slice(0, 15);

    return {
      rows: list,
      totals: T,
      monthlyCharts: {
        maxActMonth,
        sales: {
          labels: [...MONTH_NAMES],
          datasets: [
            { label: "Budget", backgroundColor: "#b0b8c4", data: mB },
            { label: "Actual", backgroundColor: "#2f5fd0", data: MONTH_NAMES.map((_, i) => (i < maxActMonth ? mA[i] : null)) },
            {
              type: "line",
              label: "Achievement %",
              yAxisID: "y1",
              borderColor: "#e19a1a",
              backgroundColor: "#e19a1a",
              data: MONTH_NAMES.map((_, i) => (i < maxActMonth && mB[i] ? (mA[i] / mB[i]) * 100 : null)),
            },
          ],
        },
        oi: {
          labels: [...MONTH_NAMES],
          datasets: [
            { label: "6105 Credit notes", backgroundColor: "#12a594", stack: "a", data: MONTH_NAMES.map((_, i) => (i < oiLastM ? oC[i] : null)) },
            { label: "6108 FOC support", backgroundColor: "#e19a1a", stack: "a", data: MONTH_NAMES.map((_, i) => (i < oiLastM ? oF[i] : null)) },
            { type: "line", label: "Budget", borderColor: "#14213d", backgroundColor: "#14213d", data: oB },
          ],
        },
        ach: {
          labels: topBudget.map((a) => a.b),
          datasets: [
            {
              label: "Achievement %",
              data: topBudget.map((a) => a.ach * 100),
              backgroundColor: topBudget.map((a) => (a.ach >= 1 ? "#1f9d55" : a.ach >= 0.9 ? "#e19a1a" : "#d64545")),
            },
          ],
        },
        gp: {
          labels: topGp.map((a) => a.b),
          datasets: [
            { label: "Gross profit", backgroundColor: "#2f5fd0", stack: "s", data: topGp.map((a) => a.gA) },
            { label: "6105 Credit notes", backgroundColor: "#12a594", stack: "s", data: topGp.map((a) => a.oCN) },
            { label: "6108 FOC support", backgroundColor: "#e19a1a", stack: "s", data: topGp.map((a) => a.oFOC) },
          ],
        },
      },
    };
  }, [fin, fromM, toM, mgr, oiLastM]);

  const bridge = useMemo(() => {
    const order = ["Existing", "New", "Discontinued", "Other"];
    return order.map((status) => {
      const list = rows.filter((a) => a.status === status);
      return { status, count: list.length, lastYear: sum(list, "lastYear"), sB: sum(list, "sB"), sA: sum(list, "sA") };
    }).filter((r) => r.count);
  }, [rows]);

  const bridgeCols = useMemo<TableColumn<(typeof bridge)[number]>[]>(
    () => [
      { header: "Brands", left: true, value: (r) => r.status },
      numCol("Count", (r) => r.count),
      numCol("2025 actual", (r) => r.lastYear),
      numCol("2026 budget", (r) => r.sB),
      numCol("Budget change", (r) => r.sB - r.lastYear, (x) => <VarianceCell value={x} />),
      numCol("2026 actual", (r) => r.sA),
      numCol("Actual change", (r) => r.sA - r.lastYear, (x) => <VarianceCell value={x} />),
    ],
    [],
  );

  const cols = useMemo<TableColumn<(typeof rows)[number]>[]>(
    () => [
      { header: "Brand", left: true, value: (a) => a.b },
      { header: "Manager", left: true, value: (a) => a.mgr },
      numCol("Sales budget", (a) => a.sB),
      numCol("Sales actual", (a) => a.sA),
      { header: "Achieved", value: (a) => a.ach, render: (a) => <AchievementBadge value={a.ach} /> },
      numCol("Variance", (a) => a.sA - a.sB, (x) => <VarianceCell value={x} />),
      { header: "Type", left: true, value: (a) => a.status },
      numCol("2025 actual", (a) => a.lastYear),
      numCol("Budget growth", (a) => (a.lastYear > 0 ? a.sB / a.lastYear - 1 : Number.NaN), (x) => formatPercent(x)),
      numCol("Actual growth", (a) => (a.lastYear > 0 ? a.sA / a.lastYear - 1 : Number.NaN), (x) => formatPercent(x)),
      numCol("COGS % budget", (a) => (a.sB ? a.cB / a.sB : Number.NaN), (x) => formatPercent(x)),
      numCol("COGS % actual", (a) => (a.sA ? a.cA / a.sA : Number.NaN), (x) => formatPercent(x)),
      numCol("Cost actual", (a) => a.cA),
      numCol("GP budget", (a) => a.gB),
      numCol("GP actual", (a) => a.gA),
      numCol("GP var", (a) => a.gA - a.gB, (x) => <VarianceCell value={x} />),
      numCol("Other inc. budget", (a) => a.oB),
      numCol("6105 Credit notes", (a) => a.oCN),
      numCol("6108 FOC", (a) => a.oFOC),
      numCol("Other inc. actual", (a) => a.oA),
      numCol("OI var", (a) => a.oA - a.oB, (x) => <VarianceCell value={x} />),
      numCol("OI % of sales", (a) => (a.sA ? a.oA / a.sA : Number.NaN), (x) => formatPercent(x)),
      numCol("GP + OI actual", (a) => a.gA + a.oA),
      numCol("GP + OI %", (a) => (a.sA ? (a.gA + a.oA) / a.sA : Number.NaN), (x) => formatPercent(x)),
    ],
    [],
  );

  const drillRows = useMemo(() => {
    if (!pick) return null;
    const bb = fin.brandBudget.find((x) => x.b === pick) ?? { s: new Array<number>(12).fill(0), c: new Array<number>(12).fill(0) };
    const mr = MONTH_NAMES.map((m, i) => ({ m, i, sB: bb.s[i] ?? 0, cB: bb.c[i] ?? 0, sA: 0, cA: 0, oB: 0, oCN: 0, oFOC: 0 }));
    for (const r of fin.act) {
      if (r[0] === 2026 && r[2] === pick) {
        mr[r[1] - 1].sA += r[3];
        mr[r[1] - 1].cA += r[4];
      }
    }
    for (const x of fin.oib) {
      if (x.b === pick) x.m.forEach((v, i) => { mr[i].oB += v; });
    }
    for (const r of fin.oi) {
      if (r[0] === 2026 && r[2] === pick) {
        if (r[3] === "6105") mr[r[1] - 1].oCN += r[4];
        else if (r[3] === "6108") mr[r[1] - 1].oFOC += r[4];
      }
    }
    return mr;
  }, [pick, fin]);

  return (
    <div>
      <div className="note">
        <b>2026 budget</b> ({fin.budFile}) vs <b>actual</b> sales &amp; cost ({fin.sources?.act === "database" ? "live DB: app.sales_daily_dims" : "JSON snapshot"}) and other income received ({fin.oiFile}, up to {formatDmy(fin.oiLast)}).
        {toM >= 10 ? ` Latest sales date: ${formatDmy(sales.lastDate)}.` : ""}
      </div>
      <div className="ctl">
        <label>
          From
          <select
            value={fromM}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFromM(v);
              if (v > toM) setToM(v);
              setPick(null);
            }}
          >
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i}>
                {m}-26
              </option>
            ))}
          </select>
        </label>
        <label>
          To
          <select
            value={toM}
            onChange={(e) => {
              const v = Number(e.target.value);
              setToM(v);
              if (fromM > v) setFromM(v);
              setPick(null);
            }}
          >
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i}>
                {m}-26
              </option>
            ))}
          </select>
        </label>
        <label>
          Manager
          <select
            value={mgr}
            onChange={(e) => {
              setMgr(e.target.value);
              setPick(null);
            }}
          >
            <option value="">All</option>
            {managers.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Sales — actual vs budget", value: formatCompact(totals.sA), sub: `budget ${formatCompact(totals.sB)} · ${formatPercent(totals.sB ? totals.sA / totals.sB : Number.NaN)} achieved`, tone: totals.sA >= totals.sB ? "" : "neg" },
          { label: "Cost of sales — actual vs budget", value: formatCompact(totals.cA), sub: `budget ${formatCompact(totals.cB)} · COGS ${formatPercent(totals.sA ? totals.cA / totals.sA : Number.NaN)} vs ${formatPercent(totals.sB ? totals.cB / totals.sB : Number.NaN)}` },
          { label: "Gross profit — actual vs budget", value: formatCompact(totals.gA), sub: `budget ${formatCompact(totals.gB)} · GP ${formatPercent(totals.sA ? totals.gA / totals.sA : Number.NaN)} vs ${formatPercent(totals.sB ? totals.gB / totals.sB : Number.NaN)}` },
          { label: "Other income received", value: formatCompact(totals.oA), sub: `budget ${formatCompact(totals.oB)} · ${formatPercent(totals.oB ? totals.oA / totals.oB : Number.NaN)} received`, tone: totals.oA >= totals.oB ? "" : "neg" },
          { label: "6105 Credit notes", value: formatCompact(totals.oCN), sub: formatNumber(totals.oCN) },
          { label: "6108 FOC support", value: formatCompact(totals.oFOC), sub: formatNumber(totals.oFOC) },
          { label: "GP + other income (actual)", value: formatCompact(totals.gA + totals.oA), sub: `${formatPercent(totals.sA ? (totals.gA + totals.oA) / totals.sA : Number.NaN)} of sales · budget ${formatPercent(totals.sB ? (totals.gB + totals.oB) / totals.sB : Number.NaN)}` },
        ]}
      />

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Growth bridge — 2025 actual to 2026 budget <span className="note">— same months; actual to date alongside</span></h3>
        <DataTable
          columns={bridgeCols}
          rows={bridge}
          rowKey={(r) => r.status}
          limit={10}
        />
      </div>

      <div className="grid">
        <div className="card">
          <h3>Monthly sales — budget vs actual</h3>
          <ChartCanvas type="bar" data={monthlyCharts.sales} options={BUDGET_SALES_OPTIONS} />
        </div>
        <div className="card">
          <h3>Monthly other income — budget vs received (6105 / 6108)</h3>
          <ChartCanvas type="bar" data={monthlyCharts.oi} options={BUDGET_OI_OPTIONS} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>Sales achievement by brand (top 15 by budget)</h3>
          <ChartCanvas type="bar" data={monthlyCharts.ach} tall options={BUDGET_ACH_OPTIONS} />
        </div>
        <div className="card">
          <h3>Gross profit &amp; other income by brand — actual (top 15)</h3>
          <ChartCanvas type="bar" data={monthlyCharts.gp} tall options={BUDGET_GP_OPTIONS} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Brand — budget vs actual <span className="note">— selected months of 2026. Click a brand for the month-by-month view.</span></h3>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => r.b}
          searchText={(r) => `${r.b} ${r.mgr}`}
          defaultSortCol={3}
          limit={100}
          onRowClick={(r) => setPick(r.b)}
          isSelected={(r) => pick === r.b}
        />
      </div>

      <div className="card">
        <h3>{pick ? `${pick} — 2026 month by month` : "Select a brand"}</h3>
        {drillRows && (
          <DataTable
            columns={(n) => [
              { header: "Month", left: true, value: (r) => r.i, render: (r) => r.m },
              n("Sales budget", (r) => r.sB),
              n("Sales actual", (r) => (r.i < monthlyCharts.maxActMonth ? r.sA : Number.NaN)),
              {
                header: "Achieved",
                value: (r) => (r.sB && r.i < monthlyCharts.maxActMonth ? r.sA / r.sB : Number.NaN),
                render: (r) => <AchievementBadge value={r.sB && r.i < monthlyCharts.maxActMonth ? r.sA / r.sB : Number.NaN} />,
              },
              n("Cost budget", (r) => r.cB),
              n("Cost actual", (r) => (r.i < monthlyCharts.maxActMonth ? r.cA : Number.NaN)),
              n("GP actual", (r) => (r.i < monthlyCharts.maxActMonth ? r.sA - r.cA : Number.NaN)),
              n("Other inc. budget", (r) => r.oB),
              n("6105 Credit notes", (r) => (r.i < oiLastM ? r.oCN : Number.NaN)),
              n("6108 FOC", (r) => (r.i < oiLastM ? r.oFOC : Number.NaN)),
            ]}
            rows={drillRows}
            rowKey={(r) => r.m}
            searchable={false}
            defaultSortCol={0}
            defaultSortDir={1}
            limit={12}
          />
        )}
      </div>
    </div>
  );
}

// ---------- 10. OTHER INCOME ----------
export function OtherIncomeTab({ fin }: { fin: FinData }) {
  const years = useMemo(() => [...new Set(fin.oi.map((r) => r[0]))].sort(), [fin.oi]);
  const accts = useMemo(() => [...new Set(fin.oi.map((r) => r[3]))].sort(), [fin.oi]);
  const brands = useMemo(() => [...new Set(fin.oi.map((r) => r[2]))].sort(), [fin.oi]);

  const [year, setYear] = useState<number>(() => years[years.length - 1] ?? 2026);
  const [acct, setAcct] = useState("");
  const [brand, setBrand] = useState("");

  const computed = useMemo(() => {
    const yearMonthSet = new Set<number>();
    let maxM = 0;
    let tot = 0;
    let cn = 0;
    let foc = 0;
    const acctMonthly = new Map<string, Float64Array>();
    const bm = new Map<string, { b: string; cn: number; foc: number; oth: number; sales: number; gp: number; bud: number }>();

    for (const r of fin.oi) {
      if (r[0] !== year) continue;
      yearMonthSet.add(r[1]);
      if (r[1] > maxM) maxM = r[1];
      if ((acct && r[3] !== acct) || (brand && r[2] !== brand)) continue;

      const amt = r[4];
      tot += amt;
      if (r[3] === "6105") cn += amt;
      else if (r[3] === "6108") foc += amt;

      let mArr = acctMonthly.get(r[3]);
      if (!mArr) {
        mArr = new Float64Array(12);
        acctMonthly.set(r[3], mArr);
      }
      if (r[1] >= 1 && r[1] <= 12) mArr[r[1] - 1] += amt;

      const a = bm.get(r[2]) ?? { b: r[2], cn: 0, foc: 0, oth: 0, sales: 0, gp: 0, bud: 0 };
      if (r[3] === "6105") a.cn += amt;
      else if (r[3] === "6108") a.foc += amt;
      else a.oth += amt;
      bm.set(r[2], a);
    }
    if (maxM === 0) maxM = 1;
    const oth = tot - cn - foc;

    let salesSum = 0;
    let gpSum = 0;
    for (const r of fin.act) {
      if (r[0] !== year || r[1] > maxM) continue;
      if (!brand || r[2] === brand) {
        salesSum += r[3];
        gpSum += r[3] - r[4];
      }
      const a = bm.get(r[2]);
      if (a) {
        a.sales += r[3];
        a.gp += r[3] - r[4];
      }
    }

    const vch = fin.oiRows
      .filter((r) => Number(r[0].slice(0, 4)) === year && (!acct || r[6] === acct) && (!brand || r[5] === brand))
      .map((r, idx) => ({ idx, d: r[0], no: r[1], nar: r[2], sup: r[3], br: r[4], bb: r[5], ac: r[6], amt: r[7] }));

    const acList = [...acctMonthly.keys()].sort();
    const acctColors: Record<string, string> = { "6105": "#12a594", "6108": "#e19a1a" };
    let budgetMonthly: number[] | null = null;
    if (year === 2026) {
      if (!brand && !acct) budgetMonthly = new Array<number>(12).fill(0);
      for (const x of fin.oib) {
        if (budgetMonthly) {
          for (let k = 0; k < 12; k++) budgetMonthly[k] += x.m[k] ?? 0;
        }
        const a = bm.get(x.b);
        if (a) {
          for (let i = 0; i < maxM; i++) a.bud += x.m[i] ?? 0;
        }
      }
    }

    const monthlyChart = {
      labels: [...MONTH_NAMES],
      datasets: [
        ...acList.map((a, i) => {
          const arr = acctMonthly.get(a)!;
          return {
            label: accountLabel(a),
            backgroundColor: acctColors[a] ?? PALETTE[(i + 3) % PALETTE.length],
            stack: "a",
            data: MONTH_NAMES.map((_, k) => (yearMonthSet.has(k + 1) ? arr[k] : null)),
          };
        }),
        ...(budgetMonthly
          ? [{ type: "line", label: "Budget", borderColor: "#14213d", backgroundColor: "#14213d", data: budgetMonthly }]
          : []),
      ],
    };

    const brandList = [...bm.values()].map((a) => ({ ...a, tot: a.cn + a.foc + a.oth }));
    const top15 = brandList.slice().sort((a, b) => b.tot - a.tot).slice(0, 15);
    const topChart = {
      labels: top15.map((a) => a.b),
      datasets: [
        { label: "6105 Credit notes", backgroundColor: "#12a594", stack: "s", data: top15.map((a) => a.cn) },
        { label: "6108 FOC support", backgroundColor: "#e19a1a", stack: "s", data: top15.map((a) => a.foc) },
        { label: "Other", backgroundColor: "#7a8a99", stack: "s", data: top15.map((a) => a.oth) },
      ],
    };

    return { maxM, tot, cn, foc, oth, salesSum, gpSum, vch, monthlyChart, brandList, topChart };
  }, [fin, year, acct, brand]);

  return (
    <div>
      <div className="note">
        <b>Other income received</b> from <i>{fin.oiFile}</i> (JSON; data to {formatDmy(fin.oiLast)}). Linked to{" "}
        {fin.sources?.act === "database" ? "live DB" : "JSON"} sales and cost by brand.
      </div>
      <div className="ctl">
        <label>
          Year
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label>
          Account
          <select value={acct} onChange={(e) => setAcct(e.target.value)}>
            <option value="">All</option>
            {accts.map((a) => (
              <option key={a} value={a}>
                {accountLabel(a)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Brand
          <select value={brand} onChange={(e) => setBrand(e.target.value)}>
            <option value="">All</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Other income received", value: formatCompact(computed.tot), sub: formatNumber(computed.tot) },
          { label: "6105 Credit notes", value: formatCompact(computed.cn), sub: formatNumber(computed.cn) },
          { label: "6108 FOC support", value: formatCompact(computed.foc), sub: formatNumber(computed.foc) },
          { label: "Other accounts", value: formatCompact(computed.oth), sub: formatNumber(computed.oth) },
          { label: "% of net sales", value: formatPercent(computed.salesSum ? computed.tot / computed.salesSum : Number.NaN), sub: `net sales Jan–${MONTH_NAMES[computed.maxM - 1]} ${formatCompact(computed.salesSum)}` },
          { label: "GP % → GP + other income %", value: `${formatPercent(computed.salesSum ? computed.gpSum / computed.salesSum : Number.NaN)} → ${formatPercent(computed.salesSum ? (computed.gpSum + computed.tot) / computed.salesSum : Number.NaN)}`, sub: "on net sales" },
          { label: "Vouchers", value: formatNumber(computed.vch.length) },
        ]}
      />

      <div className="grid">
        <div className="card">
          <h3>Monthly other income {year} by account</h3>
          <ChartCanvas type="bar" data={computed.monthlyChart} options={OI_MONTHLY_OPTIONS} />
        </div>
        <div className="card">
          <h3>Top 15 brands — other income</h3>
          <ChartCanvas type="bar" data={computed.topChart} options={OI_TOP_OPTIONS} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>By brand — other income vs sales <span className="note">— sales/cost from ERP for the same months</span></h3>
        <DataTable
          columns={(n) => [
            { header: "Brand", left: true, value: (a) => a.b },
            n("6105 Credit notes", (a) => a.cn),
            n("6108 FOC", (a) => a.foc),
            n("Other accts", (a) => a.oth),
            n("Total other income", (a) => a.tot),
            ...(year === 2026
              ? [
                  numCol<(typeof computed.brandList)[number]>("Budget (YTD)", (a) => a.bud),
                  {
                    header: "Received vs budget",
                    value: (a: (typeof computed.brandList)[number]) => (a.bud ? a.tot / a.bud : Number.NaN),
                    render: (a: (typeof computed.brandList)[number]) => <AchievementBadge value={a.bud ? a.tot / a.bud : Number.NaN} />,
                  },
                ]
              : []),
            n("Net sales", (a) => a.sales),
            n("OI % of sales", (a) => (a.sales ? a.tot / a.sales : Number.NaN), (x) => formatPercent(x)),
            n("GP %", (a) => (a.sales ? a.gp / a.sales : Number.NaN), (x) => formatPercent(x)),
            n("GP + OI %", (a) => (a.sales ? (a.gp + a.tot) / a.sales : Number.NaN), (x) => formatPercent(x)),
          ]}
          rows={computed.brandList}
          rowKey={(r) => r.b}
          searchText={(r) => r.b}
          defaultSortCol={4}
          limit={100}
        />
      </div>

      <div className="card">
        <h3>Vouchers <span className="note">— credit notes (6105) and FOC (6108) as booked</span></h3>
        <DataTable
          columns={(n) => [
            { header: "Date", left: true, value: (r) => r.d, render: (r) => formatDmy(r.d) },
            { header: "Doc no.", left: true, value: (r) => r.no },
            {
              header: "Account",
              left: true,
              value: (r) => r.ac,
              render: (r) => <span className={`tag ${r.ac === "6108" ? "t-amb" : "t-grn"}`}>{accountLabel(r.ac)}</span>,
            },
            { header: "Brand", left: true, value: (r) => r.bb },
            { header: "Supplier", left: true, value: (r) => r.sup },
            { header: "Narration", left: true, value: (r) => r.nar },
            n("Amount", (r) => r.amt, (x) => (x < 0 ? <span className="neg">{formatNumber(x)}</span> : formatNumber(x))),
          ]}
          rows={computed.vch}
          rowKey={(r) => `${r.d}-${r.no}-${r.idx}`}
          searchText={(r) => `${r.d} ${r.no} ${r.nar} ${r.sup} ${r.bb} ${r.ac}`}
          defaultSortCol={0}
          limit={300}
        />
      </div>
    </div>
  );
}

// ---------- 11. REBATES ----------
export function RebatesTab({ fin }: { fin: FinData }) {
  const years = useMemo(() => [...new Set(fin.rebate.map((r) => r[0]))].sort(), [fin.rebate]);
  const [year, setYear] = useState<number>(() => (years.includes(2025) ? 2025 : years[years.length - 1] ?? 2025));
  const [pick, setPick] = useState<string | null>(null);
  const prevYear = year - 1;

  // Single pass over fin.rebate (11k+ rows) & fin.grpSales builds all per-year maps and multi-year charts once.
  const indexed = useMemo(() => {
    type GrpAgg = { g: string; base: number; reb: number; prog: number; n: number; c: number };
    const byYear = new Map<number, Map<string, GrpAgg>>();
    const allG = new Map<string, number>();

    for (const r of fin.rebate) {
      let ym = byYear.get(r[0]);
      if (!ym) {
        ym = new Map<string, GrpAgg>();
        byYear.set(r[0], ym);
      }
      let a = ym.get(r[1]);
      if (!a) {
        a = { g: r[1], base: 0, reb: 0, prog: 0, n: 0, c: 0 };
        ym.set(r[1], a);
      }
      a.base += r[4];
      a.reb += r[5];
      a.prog += r[6];
      allG.set(r[1], (allG.get(r[1]) ?? 0) + r[5] + r[6]);
    }

    for (const r of fin.grpSales) {
      const a = byYear.get(r[0])?.get(r[1]);
      if (a) {
        a.n += r[2];
        a.c += r[3];
      }
    }

    const totalsByYear = new Map<number, { base: number; reb: number; prog: number; n: number; c: number }>();
    for (const y of years) {
      const t = { base: 0, reb: 0, prog: 0, n: 0, c: 0 };
      const ym = byYear.get(y);
      if (ym) {
        for (const a of ym.values()) {
          t.base += a.base;
          t.reb += a.reb;
          t.prog += a.prog;
          t.n += a.n;
          t.c += a.c;
        }
      }
      totalsByYear.set(y, t);
    }

    const ys = years.map((x) => ({ x, t: totalsByYear.get(x)! }));
    const yearChart = {
      labels: ys.map((o) => o.x + (o.x === 2026 ? " (Jan–Oct)" : "")),
      datasets: [
        { label: "Rebate", backgroundColor: "#2f5fd0", stack: "s", data: ys.map((o) => o.t.reb) },
        { label: "Progressive rebate", backgroundColor: "#12a594", stack: "s", data: ys.map((o) => o.t.prog) },
        {
          type: "line",
          label: "% of rebate base",
          yAxisID: "y1",
          borderColor: "#e19a1a",
          backgroundColor: "#e19a1a",
          data: ys.map((o) => (o.t.base ? ((o.t.reb + o.t.prog) / o.t.base) * 100 : null)),
        },
      ],
    };

    const top12 = [...allG.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map((x) => x[0]);
    const topChart = {
      labels: top12,
      datasets: years.map((yy) => {
        const ym = byYear.get(yy);
        return {
          label: yy + (yy === 2026 ? " (Jan–Oct)" : ""),
          backgroundColor: yearColor(yy),
          data: top12.map((g) => {
            const a = ym?.get(g);
            return a ? a.reb + a.prog : 0;
          }),
        };
      }),
    };

    return { byYear, totalsByYear, yearChart, topChart };
  }, [fin.rebate, fin.grpSales, years]);

  const computed = useMemo(() => {
    const emptyTotal = { base: 0, reb: 0, prog: 0, n: 0, c: 0 };
    const cur = indexed.byYear.get(year);
    const prv = indexed.byYear.get(prevYear);
    const T = indexed.totalsByYear.get(year) ?? emptyTotal;
    const P = indexed.totalsByYear.get(prevYear) ?? emptyTotal;
    const rows = cur
      ? [...cur.values()].map((a) => {
          const p = prv?.get(a.g);
          return { ...a, tot: a.reb + a.prog, ptot: p ? p.reb + p.prog : Number.NaN };
        })
      : [];
    return { T, P, rows, yearChart: indexed.yearChart, topChart: indexed.topChart };
  }, [indexed, year, prevYear]);

  const drill = useMemo(() => {
    if (!pick) return null;
    const byYear = years.map((x) => {
      const a = indexed.byYear.get(x)?.get(pick) ?? { g: pick, base: 0, reb: 0, prog: 0, n: 0, c: 0 };
      return { x, ...a, tot: a.reb + a.prog };
    });
    const dm = new Map<string, { k: string; base: number; reb: number; prog: number }>();
    for (const r of fin.rebate) {
      if (r[0] === year && r[1] === pick) {
        const k = r[3] || `(dept ${r[2]})`;
        const a = dm.get(k) ?? { k, base: 0, reb: 0, prog: 0 };
        a.base += r[4];
        a.reb += r[5];
        a.prog += r[6];
        dm.set(k, a);
      }
    }
    return { byYear, details: [...dm.values()] };
  }, [pick, years, year, indexed.byYear, fin.rebate]);

  const T = computed.T;
  const P = computed.P;

  return (
    <div>
      <div className="note">
        <b>Customer rebates</b> from JSON ({fin.rebFiles.join(" · ")}), compared with{" "}
        {fin.sources?.grpSales === "database" ? "live DB" : "JSON"} customer group net sales and gross profit.
      </div>
      <div className="ctl">
        <label>
          Year
          <select
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              setPick(null);
            }}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>
      <KpiGrid
        items={[
          { label: `Total rebate ${year}`, value: formatCompact(T.reb + T.prog), sub: `${formatNumber(T.reb)} rebate + ${formatNumber(T.prog)} progressive` },
          { label: "Rebate % of rebate base", value: formatPercent(T.base ? (T.reb + T.prog) / T.base : Number.NaN), sub: `base ${formatCompact(T.base)}` },
          { label: "Rebate % of net sales", value: formatPercent(T.n ? (T.reb + T.prog) / T.n : Number.NaN), sub: `net sales (customers on rebate) ${formatCompact(T.n)}` },
          { label: "GP % before → after rebate", value: `${formatPercent(T.n ? (T.n - T.c) / T.n : Number.NaN)} → ${formatPercent(T.n ? (T.n - T.c - T.reb - T.prog) / T.n : Number.NaN)}`, sub: "customer groups with rebate" },
          {
            label: `vs ${prevYear}`,
            value: Number.isFinite(P.reb) && P.reb + P.prog ? <SignedPercent value={(T.reb + T.prog) / (P.reb + P.prog) - 1} /> : "–",
            sub: P.reb + P.prog ? `${formatCompact(P.reb + P.prog)} in ${prevYear}` : "no prior year",
          },
        ]}
      />
      <div className="grid">
        <div className="card">
          <h3>Rebate by year (rebate + progressive)</h3>
          <ChartCanvas type="bar" data={computed.yearChart} options={REBATES_YEAR_OPTIONS} />
        </div>
        <div className="card">
          <h3>Top 12 customer groups — total rebate by year</h3>
          <ChartCanvas type="bar" data={computed.topChart} options={REBATES_TOP_OPTIONS} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Customer group — {year} <span className="note">— click a group for its brand / customer detail</span></h3>
        <DataTable
          columns={(n) => [
            { header: "Customer group", left: true, value: (a) => a.g },
            n("Net sales", (a) => a.n),
            n("GP %", (a) => (a.n ? (a.n - a.c) / a.n : Number.NaN), (x) => formatPercent(x)),
            n("Rebate base", (a) => a.base),
            n("Rebate", (a) => a.reb),
            n("Progressive", (a) => a.prog),
            n("Total rebate", (a) => a.tot),
            n("% of base", (a) => (a.base ? a.tot / a.base : Number.NaN), (x) => formatPercent(x)),
            n("% of net sales", (a) => (a.n ? a.tot / a.n : Number.NaN), (x) => formatPercent(x)),
            n("GP % after rebate", (a) => (a.n ? (a.n - a.c - a.tot) / a.n : Number.NaN), (x) => formatPercent(x)),
            n(`${prevYear} total rebate`, (a) => a.ptot, (x) => (Number.isFinite(x) ? formatNumber(x) : "–")),
            { header: "YoY %", value: (a) => (a.ptot > 0 ? a.tot / a.ptot - 1 : Number.NaN), render: (a) => <SignedPercent value={a.ptot > 0 ? a.tot / a.ptot - 1 : Number.NaN} /> },
          ]}
          rows={computed.rows}
          rowKey={(r) => r.g}
          searchText={(r) => r.g}
          defaultSortCol={6}
          limit={200}
          onRowClick={(r) => setPick(r.g)}
          isSelected={(r) => pick === r.g}
        />
      </div>

      <div className="card">
        <h3>{pick ?? "Select a group"}</h3>
        {drill && (
          <div className="grid" style={{ margin: 0 }}>
            <div>
              <b>By year</b>
              <DataTable
                columns={(n) => [
                  { header: "Year", left: true, value: (r) => r.x, render: (r) => `${r.x}${r.x === 2026 ? " (Jan–Oct)" : ""}` },
                  n("Net sales", (r) => r.n),
                  n("Rebate base", (r) => r.base),
                  n("Total rebate", (r) => r.tot),
                  n("% of base", (r) => (r.base ? r.tot / r.base : Number.NaN), (x) => formatPercent(x)),
                  n("% of net sales", (r) => (r.n ? r.tot / r.n : Number.NaN), (x) => formatPercent(x)),
                ]}
                rows={drill.byYear}
                rowKey={(r) => String(r.x)}
                searchable={false}
                defaultSortCol={0}
                defaultSortDir={1}
              />
            </div>
            <div>
              <b>Brand / customer detail ({year})</b>
              <DataTable
                columns={(n) => [
                  { header: "Brand / customer / dept", left: true, value: (a) => a.k },
                  n("Base", (a) => a.base),
                  n("Rebate", (a) => a.reb),
                  n("Progressive", (a) => a.prog),
                ]}
                rows={drill.details}
                rowKey={(a) => a.k}
                searchText={(a) => a.k}
                defaultSortCol={3}
                limit={30}
                maxHeight="360px"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- 17. SUPPLIER PAYABLES (LIVE FROM app.supplier_ageing) ----------
export function SupplierPayablesTab({ payables }: { payables: SupplierPayablesData }) {
  const [snapDate, setSnapDate] = useState<string>(() => payables.asOf ?? payables.snapshots[0]?.asOf ?? "");
  const [filterMode, setFilterMode] = useState<"owed" | "advances" | "all">("owed");

  const activeSnap = useMemo(
    () => payables.snapshots.find((s) => s.asOf === snapDate) ?? payables.snapshots[0] ?? null,
    [payables.snapshots, snapDate],
  );

  // In ERP supplier ageing, owed to suppliers is stored as negative numbers. Flip sign so positive = owed to supplier.
  const snapBase = useMemo(() => {
    const rawRows = activeSnap?.rows ?? [];
    const normalized: {
      accountNo: string;
      name: string;
      b1: number;
      b2: number;
      b3: number;
      b4: number;
      b5: number;
      b6: number;
      b7: number;
      owed: number;
    }[] = [];
    const owedRows: typeof normalized = [];
    const advRows: typeof normalized = [];
    let totalOwed = 0;
    let totalAdvances = 0;
    let over90 = 0;
    let over1Yr = 0;

    for (const r of rawRows) {
      if (r.total === 0) continue;
      const row = {
        accountNo: r.accountNo,
        name: r.name,
        b1: -r.days1To30,
        b2: -r.days31To60,
        b3: -r.days61To90,
        b4: -r.days91To120,
        b5: -r.days121To180,
        b6: -r.days181To360,
        b7: -r.overOneYear,
        owed: -r.total,
      };
      normalized.push(row);
      if (row.owed > 0) {
        owedRows.push(row);
        totalOwed += row.owed;
        over90 += Math.max(0, row.b4) + Math.max(0, row.b5) + Math.max(0, row.b6) + Math.max(0, row.b7);
        over1Yr += Math.max(0, row.b7);
      } else if (row.owed < 0) {
        advRows.push(row);
        totalAdvances += -row.owed;
      }
    }

    const top15Owed = owedRows.slice().sort((a, b) => b.owed - a.owed).slice(0, 15);
    const topOwedChart = {
      labels: top15Owed.map((r) => r.name.split(" ").slice(0, 3).join(" ")),
      datasets: [{ label: "Owed (QAR)", data: top15Owed.map((r) => r.owed), backgroundColor: "#2f5fd0" }],
    };

    const top15Adv = advRows.slice().sort((a, b) => a.owed - b.owed).slice(0, 15);
    const topAdvChart = {
      labels: top15Adv.map((r) => r.name.split(" ").slice(0, 3).join(" ")),
      datasets: [{ label: "Advance (QAR)", data: top15Adv.map((r) => -r.owed), backgroundColor: "#1f9d55" }],
    };

    return {
      normalized,
      owedRows,
      advRows,
      totalOwed,
      totalAdvances,
      netPayable: totalOwed - totalAdvances,
      over90,
      over1Yr,
      topOwedChart,
      topAdvChart,
    };
  }, [activeSnap]);

  const computed = useMemo(() => {
    const visible =
      filterMode === "owed" ? snapBase.owedRows : filterMode === "advances" ? snapBase.advRows : snapBase.normalized;
    const bucketValues = [0, 0, 0, 0, 0, 0, 0];
    for (const r of visible) {
      bucketValues[0] += r.b1;
      bucketValues[1] += r.b2;
      bucketValues[2] += r.b3;
      bucketValues[3] += r.b4;
      bucketValues[4] += r.b5;
      bucketValues[5] += r.b6;
      bucketValues[6] += r.b7;
    }

    return {
      visible,
      owedCount: snapBase.owedRows.length,
      advCount: snapBase.advRows.length,
      totalOwed: snapBase.totalOwed,
      totalAdvances: snapBase.totalAdvances,
      netPayable: snapBase.netPayable,
      over90: snapBase.over90,
      over1Yr: snapBase.over1Yr,
      bucketChart: {
        labels: ["1-30 d", "31-60 d", "61-90 d", "91-120 d", "121-180 d", "181-360 d", ">1 year"],
        datasets: [
          {
            label: "Payable (QAR)",
            data: bucketValues,
            backgroundColor: ["#1f9d55", "#5aa02c", "#e1c11a", "#e19a1a", "#d6743a", "#d64545", "#8a2222"],
          },
        ],
      },
      topChart: filterMode === "advances" ? snapBase.topAdvChart : snapBase.topOwedChart,
    };
  }, [snapBase, filterMode]);

  if (!activeSnap) {
    return <div className="note">No supplier payables snapshot available yet.</div>;
  }

  return (
    <div>
      <div className="note">
        <b>Supplier payables ageing</b> as of <b>{formatDmy(activeSnap.asOf)}</b> (source:{" "}
        {payables.source === "database" ? "live database — app.supplier_ageing" : "JSON fallback"}). Positive amounts
        indicate QAR owed to suppliers; negative amounts represent advances / debit balances.
      </div>
      <div className="ctl">
        <label>
          Snapshot
          <select value={activeSnap.asOf} onChange={(e) => setSnapDate(e.target.value)}>
            {payables.snapshots.map((s) => (
              <option key={s.asOf} value={s.asOf}>
                {formatDmy(s.asOf)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Show
          <select value={filterMode} onChange={(e) => setFilterMode(e.target.value as "owed" | "advances" | "all")}>
            <option value="owed">Owed to suppliers</option>
            <option value="advances">Advances / debit balances</option>
            <option value="all">All non-zero accounts</option>
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Total owed to suppliers", value: formatCompact(computed.totalOwed), sub: `${formatNumber(computed.totalOwed)} QAR · ${formatNumber(computed.owedCount)} accounts` },
          { label: "Advances paid", value: formatCompact(computed.totalAdvances), sub: `${formatNumber(computed.totalAdvances)} QAR · ${formatNumber(computed.advCount)} accounts` },
          { label: "Net payable position", value: formatCompact(computed.netPayable), sub: `${formatNumber(computed.netPayable)} QAR` },
          { label: "Over 90 days owed", value: formatCompact(computed.over90), sub: formatPercent(computed.totalOwed ? computed.over90 / computed.totalOwed : Number.NaN) + " of owed", tone: "neg" },
          { label: "Over 1 year owed", value: formatCompact(computed.over1Yr), sub: formatPercent(computed.totalOwed ? computed.over1Yr / computed.totalOwed : Number.NaN) + " of owed", tone: "neg" },
        ]}
      />

      <div className="grid">
        <div className="card">
          <h3>Payables by ageing bucket (QAR)</h3>
          <ChartCanvas type="bar" data={computed.bucketChart} options={PAYABLES_BUCKET_OPTIONS} />
        </div>
        <div className="card">
          <h3>{filterMode === "advances" ? "Top 15 suppliers by advance paid" : "Top 15 suppliers by balance owed"}</h3>
          <ChartCanvas type="bar" data={computed.topChart} options={PAYABLES_TOP_OPTIONS} />
        </div>
      </div>

      <div className="card">
        <h3>Supplier ageing detail</h3>
        <DataTable
          columns={(n) => [
            { header: "Account", left: true, value: (r) => r.accountNo },
            { header: "Supplier", left: true, value: (r) => r.name },
            n("1-30 d", (r) => r.b1),
            n("31-60 d", (r) => r.b2),
            n("61-90 d", (r) => r.b3),
            n("91-120 d", (r) => r.b4),
            n("121-180 d", (r) => r.b5),
            n("181-360 d", (r) => r.b6),
            n(">1 year", (r) => r.b7, (x) => (x > 0 ? <span className="neg">{formatNumber(x)}</span> : formatNumber(x))),
            n("Total owed (QAR)", (r) => r.owed, (x) => (x < 0 ? <span className="pos">{formatNumber(x)}</span> : formatNumber(x))),
          ]}
          rows={computed.visible}
          rowKey={(r) => r.accountNo}
          searchText={(r) => `${r.accountNo} ${r.name}`}
          defaultSortCol={9}
          limit={500}
        />
      </div>
    </div>
  );
}
