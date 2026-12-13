"use client";

import { useMemo, useState } from "react";
import type { CustomerRebateData, SalesExpenseData } from "@/lib/v2-rebate-expense-data";
import { buildPivot } from "@/lib/pivot";
import { formatCompact, formatDmy, formatNumber, formatPercent } from "../../_lib/format";
import { ChartCanvas } from "../ChartCanvas";
import { KpiGrid } from "../KpiGrid";
import { PivotTable, type PivotDimension, type PivotMeasure } from "../PivotTable";

const TOP_BAR_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  plugins: { legend: { display: false } },
  scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
};

type RebateLine = CustomerRebateData["periods"][number]["rows"][number];
type ExpenseLine = SalesExpenseData["months"][number]["rows"][number];

const REBATE_DIMENSIONS: PivotDimension<RebateLine>[] = [
  { key: "accountant", label: "Accountant", get: (r) => r.accountant },
  { key: "group", label: "Customer group", get: (r) => r.group },
  { key: "dept", label: "Dept code", get: (r) => r.deptCode },
];

const REBATE_MEASURES: PivotMeasure<RebateLine>[] = [
  { key: "sale", label: "Sale value", get: (r) => r.saleValue },
  { key: "rebate", label: "Rebate", get: (r) => r.rebateValue },
  { key: "progressive", label: "Progressive rebate", get: (r) => r.progressiveRebateValue },
  { key: "total", label: "Total rebate", get: (r) => r.rebateValue + r.progressiveRebateValue },
];

export function CustomerRebateTab({ data }: { data: CustomerRebateData }) {
  const [periodIndex, setPeriodIndex] = useState(0);
  const period = data.periods[periodIndex] ?? data.periods[0];
  const rows = period?.rows ?? [];

  const computed = useMemo(() => {
    const sum = (get: (r: RebateLine) => number) => rows.reduce((a, r) => a + get(r), 0);
    const byGroup = buildPivot(rows, (r) => r.group, () => "Total rebate", (r) => r.rebateValue + r.progressiveRebateValue).lines.slice(0, 15);
    return {
      sale: sum((r) => r.saleValue),
      rebate: sum((r) => r.rebateValue),
      progressive: sum((r) => r.progressiveRebateValue),
      groups: new Set(rows.map((r) => r.group)).size,
      chart: { labels: byGroup.map((l) => l.label), datasets: [{ label: "Total rebate (QAR)", data: byGroup.map((l) => l.total), backgroundColor: "#2f5fd0" }] },
    };
  }, [rows]);

  if (!period) return <div className="note">No customer rebate report uploaded yet. Upload one under Admin → Import Center → Finance &amp; banking.</div>;

  const total = computed.rebate + computed.progressive;
  return (
    <div>
      <div className="note">
        <b>Customer rebates</b> for <b>{formatDmy(period.periodFrom)}</b> to <b>{formatDmy(period.periodTo)}</b> (uploaded Customerwise Sales rebate report, QAR).
      </div>
      <div className="ctl">
        <label>
          Period
          <select value={periodIndex} onChange={(e) => setPeriodIndex(Number(e.target.value))}>
            {data.periods.map((p, i) => (
              <option key={`${p.periodFrom}${p.periodTo}`} value={i}>{formatDmy(p.periodFrom)} – {formatDmy(p.periodTo)}</option>
            ))}
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Sale value", value: formatCompact(computed.sale), sub: `${formatNumber(computed.sale)} QAR` },
          { label: "Rebate", value: formatCompact(computed.rebate), sub: formatPercent(computed.sale ? computed.rebate / computed.sale : Number.NaN) + " of sales" },
          { label: "Progressive rebate", value: formatCompact(computed.progressive), sub: formatPercent(computed.sale ? computed.progressive / computed.sale : Number.NaN) + " of sales" },
          { label: "Total rebate", value: formatCompact(total), sub: formatPercent(computed.sale ? total / computed.sale : Number.NaN) + " of sales", tone: "neg" },
          { label: "Customer groups", value: formatNumber(computed.groups), sub: `${formatNumber(rows.length)} lines` },
        ]}
      />

      <div className="card">
        <h3>Top 15 customer groups by total rebate</h3>
        <ChartCanvas type="bar" data={computed.chart} options={TOP_BAR_OPTIONS} />
      </div>

      <div className="card">
        <h3>Rebate pivot <span className="note">— choose rows and columns</span></h3>
        <PivotTable key={period.periodFrom + period.periodTo} rows={rows} dimensions={REBATE_DIMENSIONS} measures={REBATE_MEASURES} defaultRow="group" defaultColumn="" />
      </div>
    </div>
  );
}

export function SalesExpenseTab({ data }: { data: SalesExpenseData }) {
  const [monthIndex, setMonthIndex] = useState(0);
  const [breakdown, setBreakdown] = useState<"customer" | "ledger">("customer");
  const month = data.months[monthIndex] ?? data.months[0];

  const rows = useMemo(() => (month?.rows ?? []).filter((r) => r.breakdown === breakdown), [month, breakdown]);
  const dimensions = useMemo<PivotDimension<ExpenseLine>[]>(
    () => [
      { key: "label", label: breakdown === "customer" ? "Customer" : "Ledger", get: (r) => r.label },
      { key: "docCode", label: "Document code", get: (r) => r.docCode },
    ],
    [breakdown],
  );
  const measures = useMemo<PivotMeasure<ExpenseLine>[]>(() => [{ key: "amount", label: "Amount (QAR)", get: (r) => r.amount }], []);

  const computed = useMemo(() => {
    const byDoc = buildPivot(rows, (r) => r.docCode, () => "Amount", (r) => r.amount).lines;
    const top = buildPivot(rows, (r) => r.label, () => "Amount", (r) => r.amount).lines.slice(0, 15);
    return {
      total: byDoc.reduce((a, l) => a + l.total, 0),
      byDoc,
      chart: { labels: top.map((l) => l.label), datasets: [{ label: "Expense (QAR)", data: top.map((l) => -l.total), backgroundColor: "#d64545" }] },
    };
  }, [rows]);

  if (!month) return <div className="note">No sales expense report uploaded yet. Upload one under Admin → Import Center → Finance &amp; banking.</div>;

  return (
    <div>
      <div className="note">
        <b>Sales expenses</b> for <b>{month.period.slice(0, 7)}</b> (uploaded ERP postings by document code; costs are negative, QAR). The customer and ledger sheets hold the same postings, so pick one at a time.
      </div>
      <div className="ctl">
        <label>
          Month
          <select value={monthIndex} onChange={(e) => setMonthIndex(Number(e.target.value))}>
            {data.months.map((m, i) => (
              <option key={m.period} value={i}>{m.period.slice(0, 7)}</option>
            ))}
          </select>
        </label>
        <label>
          Breakdown
          <select value={breakdown} onChange={(e) => setBreakdown(e.target.value as "customer" | "ledger")}>
            <option value="customer">By customer</option>
            <option value="ledger">By ledger type</option>
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Total sales expenses", value: formatCompact(computed.total), sub: `${formatNumber(computed.total)} QAR`, tone: computed.total < 0 ? "neg" : "" },
          ...computed.byDoc.slice(0, 4).map((l) => ({ label: `Document ${l.label}`, value: formatCompact(l.total), sub: formatPercent(computed.total ? l.total / computed.total : Number.NaN) + " of total" })),
        ]}
      />

      {computed.chart.labels.length > 0 && (
        <div className="card">
          <h3>{breakdown === "customer" ? "Top 15 customers by expense" : "Top 15 ledger types by expense"}</h3>
          <ChartCanvas type="bar" data={computed.chart} options={TOP_BAR_OPTIONS} />
        </div>
      )}

      <div className="card">
        <h3>Expense pivot <span className="note">— choose rows and columns</span></h3>
        <PivotTable key={month.period + breakdown} rows={rows} dimensions={dimensions} measures={measures} defaultRow="label" defaultColumn="docCode" />
      </div>
    </div>
  );
}
