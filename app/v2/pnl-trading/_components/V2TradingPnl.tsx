"use client";

import { useMemo, useState } from "react";
import { tradingSuppliers } from "@/lib/trading-dashboard-data";
import type { TradingMonth } from "@/lib/trading-pnl";
import { formatCompact, formatNumber } from "../../trading-distribution/_lib/format";
import { ChartCanvas } from "../../trading-distribution/_components/ChartCanvas";
import { DataTable, numCol, type TableColumn } from "../../trading-distribution/_components/DataTable";
import { AchievementBadge, KpiGrid, type KpiItem } from "../../trading-distribution/_components/KpiGrid";

type ViewId = "statement" | "budget" | "suppliers";
type DisplayMode = "qar" | "pct";
type SupplierRow = (typeof tradingSuppliers)[number];

const VIEWS: readonly [ViewId, string][] = [
  ["statement", "P&L Statement"],
  ["budget", "Budget vs Actual"],
  ["suppliers", "Supplier Income"],
];

const total = (list: number[]) => list.reduce((a, b) => a + b, 0);
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const signed = (value: number) => `${value >= 0 ? "+" : ""}${formatNumber(value)}`;
const groupVal = (m: TradingMonth, ...codes: string[]) => total(codes.map((c) => m.groups[c] ?? 0));

function opexBreakdown(m: TradingMonth) {
  const discounts = groupVal(m, "6200");
  const staff = groupVal(m, "7000");
  const overhead = groupVal(m, "7100", "7200", "7700", "7900", "8000");
  const totalOpex = m.netProfit - (m.grossProfit + m.otherIncome);
  const residual = totalOpex - (discounts + staff + overhead);
  return {
    discounts,
    staff,
    overhead: overhead + residual,
    totalOpex,
  };
}

export function V2TradingPnl({ months, year }: { months: TradingMonth[]; year: number }) {
  const [view, setView] = useState<ViewId>("statement");
  const [selected, setSelected] = useState<number>(-1);
  const [mode, setMode] = useState<DisplayMode>("qar");
  const [showChannels, setShowChannels] = useState<boolean>(false);

  const wholePeriod = selected < 0 || selected >= months.length;
  const activeRows = useMemo(
    () => (wholePeriod ? months : [months[selected]]),
    [months, selected, wholePeriod],
  );

  const supplierCols = useMemo<TableColumn<SupplierRow>[]>(
    () => [
      { header: "Brand", left: true, value: (r) => r.brand },
      numCol("6105 Other Income", (r) => r.creditNotes),
      numCol("6108 FOC", (r) => r.freeOfCharge),
      numCol("Total actual", (r) => r.total),
      numCol("Budget", (r) => r.budget),
      numCol("Variance", (r) => r.difference, (v) => (
        <span className={v >= 0 ? "pos" : "neg"} style={{ fontWeight: 600 }}>
          {signed(v)}
        </span>
      )),
    ],
    [],
  );

  const trendOptions = useMemo<Record<string, unknown>>(
    () => ({
      onClick: (_event: unknown, elements: Array<{ index: number }>) => {
        if (!elements.length) return;
        const idx = elements[0].index;
        setSelected((prev) => (prev === idx ? -1 : idx));
      },
      scales: {
        y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
        y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => `${v}%` } },
        x: { grid: { display: false } },
      },
    }),
    [],
  );

  const bridgeOptions = useMemo<Record<string, unknown>>(
    () => ({
      indexAxis: "y",
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx: { raw: unknown }) => ` ${formatNumber(Number(ctx.raw))} QAR`,
          },
        },
      },
      scales: {
        x: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
        y: { grid: { display: false } },
      },
    }),
    [],
  );

  const budgetBarOptions = useMemo<Record<string, unknown>>(
    () => ({
      onClick: (_event: unknown, elements: Array<{ index: number }>) => {
        if (!elements.length) return;
        const idx = elements[0].index;
        setSelected((prev) => (prev === idx ? -1 : idx));
      },
      scales: {
        y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
        x: { grid: { display: false } },
      },
    }),
    [],
  );

  const charts = useMemo(() => {
    const labels = months.map((m) => m.month);
    const tint = (hex: string, idx: number) => (selected < 0 || selected === idx ? hex : `${hex}4d`);

    const selSales = total(activeRows.map((m) => m.sales));
    const selCogs = total(activeRows.map((m) => m.costOfGoods));
    const selGp = total(activeRows.map((m) => m.grossProfit));
    const selOi = total(activeRows.map((m) => m.otherIncome));
    const selOpexAbs = Math.abs(total(activeRows.map((m) => opexBreakdown(m).totalOpex)));
    const selNet = total(activeRows.map((m) => m.netProfit));

    return {
      trend: {
        labels,
        datasets: [
          {
            label: "Net sales",
            backgroundColor: months.map((_, i) => tint("#2f5fd0", i)),
            data: months.map((m) => m.sales),
          },
          {
            label: "Gross profit",
            backgroundColor: months.map((_, i) => tint("#12a594", i)),
            data: months.map((m) => m.grossProfit),
          },
          {
            type: "line",
            label: "Net margin %",
            yAxisID: "y1",
            borderColor: "#1f9d55",
            backgroundColor: "#1f9d55",
            tension: 0.25,
            data: months.map((m) => (m.sales ? Number(((m.netProfit / m.sales) * 100).toFixed(2)) : null)),
          },
        ],
      },
      bridge: {
        labels: ["Net sales", "COGS", "Gross profit", "Other income", "Operating expenses", "Net profit"],
        datasets: [
          {
            label: "QAR",
            data: [selSales, -selCogs, selGp, selOi, -selOpexAbs, selNet],
            backgroundColor: [
              "#2f5fd0",
              "#b0b8c4",
              "#12a594",
              "#3a9ad9",
              "#e19a1a",
              selNet >= 0 ? "#1f9d55" : "#d64545",
            ],
          },
        ],
      },
      salesBudget: {
        labels,
        datasets: [
          {
            label: "Actual",
            backgroundColor: months.map((_, i) => tint("#2f5fd0", i)),
            data: months.map((m) => m.sales),
          },
          {
            label: "Budget",
            backgroundColor: months.map((_, i) => tint("#b0b8c4", i)),
            data: months.map((m) => m.salesBudget ?? 0),
          },
        ],
      },
      gpBudget: {
        labels,
        datasets: [
          {
            label: "GP actual",
            backgroundColor: months.map((_, i) => tint("#12a594", i)),
            data: months.map((m) => m.grossProfit),
          },
          {
            label: "GP budget",
            backgroundColor: months.map((_, i) => tint("#b0b8c4", i)),
            data: months.map((m) => m.grossProfitBudget ?? 0),
          },
          {
            label: "Other inc. actual",
            backgroundColor: months.map((_, i) => tint("#e19a1a", i)),
            data: months.map((m) => m.otherIncome),
          },
        ],
      },
    };
  }, [months, activeRows, selected]);

  if (!months.length) {
    return (
      <div className="card">
        <h3>P&amp;L ({year})</h3>
        <div className="note">No trading P&amp;L has been loaded for {year} yet.</div>
      </div>
    );
  }

  const range = `${months[0].month}–${months[months.length - 1].month}`;
  const periodLabel = wholePeriod ? `${range} ${year}` : `${months[selected].month} ${year}`;
  const sumOf = (pick: (m: TradingMonth) => number) => total(activeRows.map(pick));
  const compare = (actual: (m: TradingMonth) => number, budget: (m: TradingMonth) => number | null) => {
    const budgeted = activeRows.filter((m) => budget(m) !== null);
    return {
      count: budgeted.length,
      budget: total(budgeted.map((m) => budget(m) as number)),
      actual: total(budgeted.map(actual)),
    };
  };

  const sales = sumOf((m) => m.sales);
  const grossProfit = sumOf((m) => m.grossProfit);
  const otherIncome = sumOf((m) => m.otherIncome);
  const opexAbs = Math.abs(sumOf((m) => opexBreakdown(m).totalOpex));
  const netProfit = sumOf((m) => m.netProfit);
  const gpMargin = sales ? grossProfit / sales : 0;
  const netMargin = sales ? netProfit / sales : 0;

  const salesCmp = compare((m) => m.sales, (m) => m.salesBudget);
  const gpCmp = compare((m) => m.grossProfit, (m) => m.grossProfitBudget);
  const marginRows = activeRows.filter((m) => m.salesBudget !== null && m.grossProfitBudget !== null);
  const marginBudget = marginRows.length
    ? total(marginRows.map((m) => m.grossProfitBudget as number)) /
      total(marginRows.map((m) => m.salesBudget as number))
    : null;

  const cocaRows = activeRows.filter((m) => m.cocaCola !== null);
  const cocaCola = total(cocaRows.map((m) => m.cocaCola as number));
  const netWithCoca = netProfit + cocaCola;

  const kpiItems: KpiItem[] = [
    {
      label: `Net sales (${periodLabel})`,
      value: `${formatCompact(sales)} QAR`,
      sub: salesCmp.count ? (
        <>
          {percent(salesCmp.actual / salesCmp.budget)} of {formatCompact(salesCmp.budget)} budget{" "}
          <span className={salesCmp.actual >= salesCmp.budget ? "pos" : "neg"}>
            ({signed(salesCmp.actual - salesCmp.budget)})
          </span>
        </>
      ) : (
        "No monthly budget"
      ),
      tone: salesCmp.count && salesCmp.actual < salesCmp.budget ? "neg" : "",
    },
    {
      label: "Gross profit",
      value: `${formatCompact(grossProfit)} QAR`,
      sub: (
        <>
          GP margin <b>{percent(gpMargin)}</b>
          {marginBudget !== null ? ` · budget ${percent(marginBudget)}` : ""}
          {gpCmp.count ? (
            <span className={gpCmp.actual >= gpCmp.budget ? "pos" : "neg"}>
              {" "}
              ({signed(gpCmp.actual - gpCmp.budget)})
            </span>
          ) : null}
        </>
      ),
    },
    {
      label: "Other income",
      value: `${formatCompact(otherIncome)} QAR`,
      sub: sales ? `${percent(otherIncome / sales)} of sales · 6105 + 6108` : "",
    },
    {
      label: "Operating expenses",
      value: `${formatCompact(opexAbs)} QAR`,
      sub: sales ? `${percent(opexAbs / sales)} of sales (discounts, staff, overhead)` : "",
    },
    {
      label: "Operating net profit",
      value: `${formatCompact(netProfit)} QAR`,
      sub: sales ? `Net margin ${percent(netMargin)}` : "",
      tone: netProfit >= 0 ? "pos" : "neg",
    },
    {
      label: "Net profit incl. Coca Cola",
      value: `${formatCompact(netWithCoca)} QAR`,
      sub: `+${formatCompact(cocaCola)} Coca Cola${cocaRows.length < activeRows.length ? ` (${cocaRows.length}/${activeRows.length} mo)` : ""}`,
      tone: netWithCoca >= 0 ? "pos" : "neg",
    },
  ];

  const periodTotal = (pick: (m: TradingMonth) => number) => total(months.map(pick));
  const ytdSales = periodTotal((m) => m.sales);
  const ytdNet = periodTotal((m) => m.netProfit);
  const ytdCoca = periodTotal((m) => m.cocaCola ?? 0);

  const fmtCell = (val: number, monthSales: number, isPctRow = false) => {
    if (isPctRow) return monthSales ? percent(val) : "–";
    if (mode === "pct") return monthSales ? `${((val / monthSales) * 100).toFixed(1)}%` : "–";
    return val ? formatNumber(val) : "–";
  };

  type MatrixRow = {
    key: string;
    label: string;
    values: (number | null)[];
    ytd: number;
    kind?: "normal" | "indent" | "subtotal" | "ratio" | "total" | "final";
    expandable?: boolean;
  };

  const statementSections: { title: string; rows: MatrixRow[] }[] = [
    {
      title: "Revenue & Cost of Sales",
      rows: [
        {
          key: "sales",
          label: "Net sales (6000)",
          values: months.map((m) => m.sales),
          ytd: ytdSales,
          kind: "normal",
          expandable: true,
        },
        ...(showChannels
          ? [
              {
                key: "cash",
                label: "Cash sales (6020)",
                values: months.map((m) => m.cash),
                ytd: periodTotal((m) => m.cash),
                kind: "indent" as const,
              },
              {
                key: "credit",
                label: "Credit sales (6010)",
                values: months.map((m) => m.credit),
                ytd: periodTotal((m) => m.credit),
                kind: "indent" as const,
              },
              {
                key: "card",
                label: "Card sales (6030)",
                values: months.map((m) => m.card),
                ytd: periodTotal((m) => m.card),
                kind: "indent" as const,
              },
            ]
          : []),
        {
          key: "cogs",
          label: "Cost of goods sold (6500)",
          values: months.map((m) => -m.costOfGoods),
          ytd: -periodTotal((m) => m.costOfGoods),
          kind: "normal",
        },
        {
          key: "gp",
          label: "Gross profit (trading)",
          values: months.map((m) => m.grossProfit),
          ytd: periodTotal((m) => m.grossProfit),
          kind: "subtotal",
        },
        {
          key: "gpm",
          label: "Gross margin %",
          values: months.map((m) => (m.sales ? m.grossProfit / m.sales : null)),
          ytd: ytdSales ? periodTotal((m) => m.grossProfit) / ytdSales : 0,
          kind: "ratio",
        },
      ],
    },
    {
      title: "Other Operating Income",
      rows: [
        {
          key: "cn",
          label: "Supplier credit notes (6105)",
          values: months.map((m) => m.creditNotes),
          ytd: periodTotal((m) => m.creditNotes),
          kind: "indent",
        },
        {
          key: "foc",
          label: "Free of charge support (6108)",
          values: months.map((m) => m.freeOfCharge),
          ytd: periodTotal((m) => m.freeOfCharge),
          kind: "indent",
        },
        {
          key: "oi-other",
          label: "Other income accounts",
          values: months.map((m) => m.otherIncome - m.creditNotes - m.freeOfCharge),
          ytd: periodTotal((m) => m.otherIncome - m.creditNotes - m.freeOfCharge),
          kind: "indent",
        },
        {
          key: "oi-tot",
          label: "Total other income (6100)",
          values: months.map((m) => m.otherIncome),
          ytd: periodTotal((m) => m.otherIncome),
          kind: "subtotal",
        },
      ],
    },
    {
      title: "Operating Expenses",
      rows: [
        {
          key: "disc",
          label: "Sales discounts, rebates & shelf rent (6200)",
          values: months.map((m) => opexBreakdown(m).discounts),
          ytd: periodTotal((m) => opexBreakdown(m).discounts),
          kind: "indent",
        },
        {
          key: "staff",
          label: "Staff cost (7000)",
          values: months.map((m) => opexBreakdown(m).staff),
          ytd: periodTotal((m) => opexBreakdown(m).staff),
          kind: "indent",
        },
        {
          key: "overhead",
          label: "Rent, general, selling, finance & depreciation",
          values: months.map((m) => opexBreakdown(m).overhead),
          ytd: periodTotal((m) => opexBreakdown(m).overhead),
          kind: "indent",
        },
        {
          key: "opex-tot",
          label: "Total operating expenses",
          values: months.map((m) => opexBreakdown(m).totalOpex),
          ytd: periodTotal((m) => opexBreakdown(m).totalOpex),
          kind: "subtotal",
        },
      ],
    },
    {
      title: "Net Profit",
      rows: [
        {
          key: "net",
          label: "Operating net profit",
          values: months.map((m) => m.netProfit),
          ytd: ytdNet,
          kind: "total",
        },
        {
          key: "netm",
          label: "Operating net margin %",
          values: months.map((m) => (m.sales ? m.netProfit / m.sales : null)),
          ytd: ytdSales ? ytdNet / ytdSales : 0,
          kind: "ratio",
        },
        {
          key: "coca",
          label: "Add: Income from Coca Cola (snapshot)",
          values: months.map((m) => m.cocaCola),
          ytd: ytdCoca,
          kind: "indent",
        },
        {
          key: "net-coca",
          label: "Net profit (incl. Coca Cola)",
          values: months.map((m) => (m.cocaCola !== null ? m.netProfit + m.cocaCola : m.netProfit)),
          ytd: ytdNet + ytdCoca,
          kind: "final",
        },
      ],
    },
  ];

  const planned = months.filter((m) => m.salesBudget !== null);
  const salesPlannedTotal = total(planned.map((m) => m.sales));
  const budgetTotal = total(planned.map((m) => m.salesBudget as number));
  const supTotal = (key: "creditNotes" | "freeOfCharge" | "total" | "budget" | "difference") =>
    total(tradingSuppliers.map((r) => r[key]));

  return (
    <div>
      <div className="note">
        Budget vs actual, {range} {year}. Read from the database; amounts in QAR as reported in the P&amp;L.
      </div>

      <div className="ctl" style={{ justifyContent: "space-between" }}>
        <div className="bar-presets" role="group" aria-label="P&L sections">
          <span className="bar-section-label">View</span>
          {VIEWS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`preset-btn ${view === id ? "on" : ""}`}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {view !== "suppliers" && (
          <div className="bar-presets" role="group" aria-label="Period filter">
            <span className="bar-section-label">Period</span>
            <button
              type="button"
              className={`preset-btn ${wholePeriod ? "on" : ""}`}
              onClick={() => setSelected(-1)}
            >
              YTD ({range})
            </button>
            {months.map((m, i) => (
              <button
                key={m.month}
                type="button"
                className={`preset-btn ${selected === i ? "on" : ""}`}
                onClick={() => setSelected(selected === i ? -1 : i)}
              >
                {m.month}
              </button>
            ))}
          </div>
        )}
      </div>

      <KpiGrid items={kpiItems} />

      {view === "statement" && (
        <>
          <div className="grid">
            <div className="card">
              <h3>
                Monthly revenue, gross profit &amp; net margin % ({year})
                <span className="note" style={{ fontWeight: 400, marginLeft: 8 }}>
                  Click any month bar to focus KPIs
                </span>
              </h3>
              <ChartCanvas type="bar" data={charts.trend} options={trendOptions} />
            </div>

            <div className="card">
              <h3>P&amp;L bridge — {periodLabel} (QAR)</h3>
              <ChartCanvas type="bar" data={charts.bridge} options={bridgeOptions} />
            </div>
          </div>

          <div className="card" style={{ marginBottom: 12 }}>
            <div className="v2td-card-head">
              <h3>
                Income statement — {range} {year}
                <span className="note" style={{ fontWeight: 400, marginLeft: 8 }}>
                  {mode === "qar" ? "Amounts in QAR · costs negative" : "Common-size (% of monthly net sales)"}
                </span>
              </h3>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`b ${mode === "qar" ? "on" : ""}`}
                  onClick={() => setMode("qar")}
                >
                  QAR
                </button>
                <button
                  type="button"
                  className={`b ${mode === "pct" ? "on" : ""}`}
                  onClick={() => setMode("pct")}
                >
                  % of sales
                </button>
              </div>
            </div>

            <div className="tw" style={{ maxHeight: 680 }}>
              <table className="v2td-cfo">
                <thead>
                  <tr>
                    <th className="l">Line item</th>
                    {months.map((m, i) => (
                      <th
                        key={m.month}
                        className={selected === i ? "v2td-col-sel" : undefined}
                        onClick={() => setSelected(selected === i ? -1 : i)}
                        title="Click to filter period"
                      >
                        {m.month}
                      </th>
                    ))}
                    <th>YTD Total</th>
                    <th>% Sales</th>
                  </tr>
                </thead>
                {statementSections.map((section) => (
                  <tbody key={section.title}>
                    <tr className="v2td-sec-row">
                      <td className="l" colSpan={months.length + 3}>
                        {section.title}
                      </td>
                    </tr>
                    {section.rows.map((row) => {
                      const isRatio = row.kind === "ratio";
                      const rowCls =
                        row.kind === "final"
                          ? "v2td-final-row"
                          : row.kind === "total"
                            ? "v2td-tot-row"
                            : row.kind === "subtotal"
                              ? "v2td-sub-row"
                              : row.kind === "ratio"
                                ? "v2td-ratio-row"
                                : undefined;
                      const pctOfSales = ytdSales ? (Math.abs(row.ytd) / ytdSales) * 100 : null;
                      return (
                        <tr key={row.key} className={rowCls}>
                          <td
                            className="l"
                            style={row.kind === "indent" ? { paddingLeft: 24, color: "var(--mut)" } : undefined}
                          >
                            {row.expandable ? (
                              <button
                                type="button"
                                className="v2td-inline-toggle"
                                onClick={() => setShowChannels((v) => !v)}
                              >
                                <span className="v2td-tree-arrow" aria-hidden="true">
                                  {showChannels ? "▾" : "▸"}
                                </span>
                                {row.label}
                              </button>
                            ) : (
                              row.label
                            )}
                          </td>
                          {row.values.map((v, i) => {
                            const colCls = selected === i ? "v2td-col-sel" : "";
                            if (v === null) {
                              return (
                                <td key={i} className={colCls || undefined} style={{ color: "var(--mut)" }}>
                                  –
                                </td>
                              );
                            }
                            const tone =
                              v < 0
                                ? "neg"
                                : row.kind === "total" || row.kind === "final"
                                  ? "pos"
                                  : "";
                            return (
                              <td key={i} className={`${colCls} ${tone}`.trim() || undefined}>
                                {fmtCell(v, months[i].sales, isRatio)}
                              </td>
                            );
                          })}
                          <td
                            className={
                              row.ytd < 0
                                ? "neg"
                                : row.kind === "total" || row.kind === "final"
                                  ? "pos"
                                  : undefined
                            }
                          >
                            {fmtCell(row.ytd, ytdSales, isRatio)}
                          </td>
                          <td style={{ color: "var(--mut)" }}>
                            {isRatio || pctOfSales === null ? "–" : `${pctOfSales.toFixed(1)}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </div>
        </>
      )}

      {view === "budget" && (
        <>
          <div className="grid">
            <div className="card">
              <h3>Sales — Actual vs budget ({year})</h3>
              <ChartCanvas type="bar" data={charts.salesBudget} options={budgetBarOptions} />
            </div>
            <div className="card">
              <h3>Gross profit &amp; other income vs budget ({year})</h3>
              <ChartCanvas type="bar" data={charts.gpBudget} options={budgetBarOptions} />
            </div>
          </div>

          <div className="card" style={{ marginBottom: 12 }}>
            <h3>
              Monthly budget vs actual &amp; sales channels ({range}, QAR)
              <span className="note" style={{ fontWeight: 400, marginLeft: 8 }}>
                Click a month row to filter KPIs above
              </span>
            </h3>
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th className="l">Month</th>
                    <th>Cash 6020</th>
                    <th>Credit 6010</th>
                    <th>Card 6030</th>
                    <th>Sales actual</th>
                    <th>Sales budget</th>
                    <th>Variance</th>
                    <th>Achieved</th>
                    <th>COGS</th>
                    <th>Gross profit</th>
                    <th>Net profit</th>
                    <th>Coca Cola</th>
                    <th>Total w/ Coca Cola</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m, i) => {
                    const diff = m.salesBudget !== null ? m.sales - m.salesBudget : null;
                    const ach = m.salesBudget ? m.sales / m.salesBudget : Number.NaN;
                    const withCoca = m.cocaCola !== null ? m.netProfit + m.cocaCola : null;
                    return (
                      <tr
                        key={m.month}
                        className={`click ${selected === i ? "sel" : ""}`}
                        onClick={() => setSelected(selected === i ? -1 : i)}
                      >
                        <td className="l" style={{ fontWeight: 600 }}>
                          {m.month}
                        </td>
                        <td>{formatNumber(m.cash)}</td>
                        <td>{formatNumber(m.credit)}</td>
                        <td>{formatNumber(m.card)}</td>
                        <td>{formatNumber(m.sales)}</td>
                        <td>{m.salesBudget === null ? "–" : formatNumber(m.salesBudget)}</td>
                        <td className={diff === null ? undefined : diff < 0 ? "neg" : "pos"}>
                          {diff === null ? "–" : signed(diff)}
                        </td>
                        <td>
                          <AchievementBadge value={ach} />
                        </td>
                        <td>{formatNumber(m.costOfGoods)}</td>
                        <td>{formatNumber(m.grossProfit)}</td>
                        <td className={m.netProfit < 0 ? "neg" : "pos"}>{formatNumber(m.netProfit)}</td>
                        <td className={(m.cocaCola ?? 0) < 0 ? "neg" : undefined}>
                          {m.cocaCola === null ? "–" : formatNumber(m.cocaCola)}
                        </td>
                        <td className={withCoca !== null && withCoca < 0 ? "neg" : undefined}>
                          {withCoca === null ? "–" : formatNumber(withCoca)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="v2td-tot-row">
                    <td className="l">Total</td>
                    <td>{formatNumber(periodTotal((m) => m.cash))}</td>
                    <td>{formatNumber(periodTotal((m) => m.credit))}</td>
                    <td>{formatNumber(periodTotal((m) => m.card))}</td>
                    <td>{formatNumber(salesPlannedTotal)}</td>
                    <td>{formatNumber(budgetTotal)}</td>
                    <td className={salesPlannedTotal < budgetTotal ? "neg" : "pos"}>
                      {signed(salesPlannedTotal - budgetTotal)}
                    </td>
                    <td>
                      <AchievementBadge value={budgetTotal ? salesPlannedTotal / budgetTotal : Number.NaN} />
                    </td>
                    <td>{formatNumber(periodTotal((m) => m.costOfGoods))}</td>
                    <td>{formatNumber(periodTotal((m) => m.grossProfit))}</td>
                    <td className={ytdNet < 0 ? "neg" : "pos"}>{formatNumber(ytdNet)}</td>
                    <td>{formatNumber(ytdCoca)}</td>
                    <td>{formatNumber(ytdNet + ytdCoca)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {view === "suppliers" && (
        <div className="card" style={{ marginBottom: 12 }}>
          <h3>
            Supplier income by brand — Jan–Oct snapshot (accounts 6105 + 6108)
            <span className="note" style={{ fontWeight: 400, marginLeft: 8 }}>
              Source: supplier file (5,587 below P&amp;L on 6105; Perfume budget assumed Artemios)
            </span>
          </h3>
          <DataTable
            columns={supplierCols}
            rows={tradingSuppliers}
            rowKey={(r) => r.brand}
            searchText={(r) => r.brand}
            defaultSortCol={3}
            defaultSortDir={-1}
            footer={`Total — 6105: ${formatNumber(supTotal("creditNotes"))} · 6108 FOC: ${formatNumber(supTotal("freeOfCharge"))} · Actual: ${formatNumber(supTotal("total"))} · Budget: ${formatNumber(supTotal("budget"))} · Variance: ${signed(supTotal("difference"))} QAR`}
          />
        </div>
      )}

      <div className="note">
        Brand-wise actual sales are not in the supplied files. Sales, cost, other income, channels and net profit come from the database. Gross profit budgets, Coca Cola income and the supplier table are a Jan–Oct snapshot of the supplied Excel files.
      </div>
    </div>
  );
}
