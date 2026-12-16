"use client";

import { useMemo, useState } from "react";
import { tradingSuppliers } from "@/lib/trading-dashboard-data";
import type { TradingMonth } from "@/lib/trading-pnl";
import { formatCompact, formatNumber } from "../../trading-distribution/_lib/format";
import { ChartCanvas } from "../../trading-distribution/_components/ChartCanvas";
import { DataTable, numCol, type TableColumn } from "../../trading-distribution/_components/DataTable";
import { AchievementBadge, KpiGrid, type KpiItem } from "../../trading-distribution/_components/KpiGrid";

const total = (list: number[]) => list.reduce((a, b) => a + b, 0);
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const signed = (value: number) => `${value >= 0 ? "+" : ""}${formatNumber(value)}`;

const BAR_OPTIONS: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
    x: { grid: { display: false } },
  },
};

const NET_OPTIONS: Record<string, unknown> = {
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx: { raw: unknown }) => ` Net profit: ${formatNumber(Number(ctx.raw))} QAR`,
      },
    },
  },
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
    x: { grid: { display: false } },
  },
};

type SupplierRow = (typeof tradingSuppliers)[number];

export function V2TradingPnl({ months, year }: { months: TradingMonth[]; year: number }) {
  const [selected, setSelected] = useState<number>(-1);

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
      numCol("Difference", (r) => r.difference, (v) => (
        <span className={v >= 0 ? "pos" : "neg"} style={{ fontWeight: 600 }}>
          {signed(v)}
        </span>
      )),
    ],
    [],
  );

  const charts = useMemo(() => {
    const labels = months.map((m) => m.month);
    const pair = (
      actualColor: string,
      actual: (m: TradingMonth) => number,
      budget: (m: TradingMonth) => number | null,
    ) => ({
      labels,
      datasets: [
        { label: "Actual", backgroundColor: actualColor, data: months.map(actual) },
        { label: "Budget", backgroundColor: "#b0b8c4", data: months.map((m) => budget(m) ?? 0) },
      ],
    });

    return {
      sales: pair("#2f5fd0", (m) => m.sales, (m) => m.salesBudget),
      grossProfit: pair("#12a594", (m) => m.grossProfit, (m) => m.grossProfitBudget),
      otherIncome: pair("#e19a1a", (m) => m.otherIncome, (m) => m.otherIncomeBudget),
      netProfit: {
        labels,
        datasets: [
          {
            label: "Net profit",
            data: months.map((m) => m.netProfit),
            backgroundColor: months.map((m) => (m.netProfit >= 0 ? "#1f9d55" : "#d64545")),
          },
        ],
      },
    };
  }, [months]);

  if (!months.length) {
    return (
      <div className="card">
        <h3>Trading P&amp;L ({year})</h3>
        <div className="note">No trading P&amp;L has been loaded for {year} yet.</div>
      </div>
    );
  }

  const range = `${months[0].month}–${months[months.length - 1].month}`;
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
  const netProfit = sumOf((m) => m.netProfit);
  const margin = sales ? grossProfit / sales : 0;

  const salesCmp = compare((m) => m.sales, (m) => m.salesBudget);
  const gpCmp = compare((m) => m.grossProfit, (m) => m.grossProfitBudget);
  const oiCmp = compare((m) => m.otherIncome, (m) => m.otherIncomeBudget);
  const marginCompare = compare(
    (m) => m.grossProfit,
    (m) => (m.salesBudget === null || m.grossProfitBudget === null ? null : m.grossProfitBudget),
  );
  const marginSales = compare(
    (m) => m.sales,
    (m) => (m.salesBudget === null || m.grossProfitBudget === null ? null : m.salesBudget),
  );
  const marginBudget = marginSales.budget ? marginCompare.budget / marginSales.budget : null;
  const marginDiffPts =
    marginBudget !== null && marginSales.actual
      ? (marginCompare.actual / marginSales.actual - marginBudget) * 100
      : null;

  const cocaMonths = activeRows.filter((m) => m.cocaCola !== null);
  const cocaCola = total(cocaMonths.map((m) => m.cocaCola as number));
  const netWithCoca = netProfit + cocaCola;

  const cmpSub = (c: { count: number; budget: number; actual: number }) => {
    if (!c.count) return "No monthly budget in files";
    const scope = c.count < activeRows.length ? ` (${c.count}/${activeRows.length} mo)` : "";
    const diff = c.actual - c.budget;
    return (
      <>
        Budget {formatCompact(c.budget)}
        {scope} · {c.budget ? percent(c.actual / c.budget) : "–"}{" "}
        <span className={diff >= 0 ? "pos" : "neg"}>
          ({diff >= 0 ? "▲" : "▼"} {signed(diff)})
        </span>
      </>
    );
  };

  const kpiItems: KpiItem[] = [
    {
      label: "Sales",
      value: `${formatCompact(sales)} QAR`,
      sub: cmpSub(salesCmp),
      tone: salesCmp.count ? (salesCmp.actual >= salesCmp.budget ? "" : "neg") : "",
    },
    {
      label: "Gross profit",
      value: `${formatCompact(grossProfit)} QAR`,
      sub: cmpSub(gpCmp),
      tone: gpCmp.count ? (gpCmp.actual >= gpCmp.budget ? "" : "neg") : "",
    },
    {
      label: "Other income",
      value: `${formatCompact(otherIncome)} QAR`,
      sub: cmpSub(oiCmp),
      tone: oiCmp.count ? (oiCmp.actual >= oiCmp.budget ? "" : "neg") : "",
    },
    {
      label: "Net profit",
      value: `${formatCompact(netProfit)} QAR`,
      sub: sales ? `${percent(netProfit / sales)} of sales` : "Actual only",
      tone: netProfit >= 0 ? "pos" : "neg",
    },
    {
      label: "Income from Coca Cola",
      value: `${formatCompact(cocaCola)} QAR`,
      sub:
        cocaMonths.length < activeRows.length
          ? `Excel snapshot covers ${cocaMonths.length} of ${activeRows.length} months`
          : "Excel snapshot",
    },
    {
      label: "Net profit with Coca Cola",
      value: `${formatCompact(netWithCoca)} QAR`,
      sub: sales ? `${percent(netWithCoca / sales)} of sales` : "",
      tone: netWithCoca >= 0 ? "pos" : "neg",
    },
    {
      label: "Gross margin",
      value: percent(margin),
      sub:
        marginBudget === null || marginDiffPts === null ? (
          "No monthly budget in files"
        ) : (
          <>
            Budget {percent(marginBudget)}{" "}
            <span className={marginDiffPts >= 0 ? "pos" : "neg"}>
              ({marginDiffPts >= 0 ? "▲ +" : "▼ "}
              {marginDiffPts.toFixed(1)} pts)
            </span>
          </>
        ),
    },
  ];

  const periodTotal = (pick: (m: TradingMonth) => number) => total(months.map(pick));
  const periodGroup = (...codes: string[]) =>
    periodTotal((m) => total(codes.map((code) => m.groups[code] ?? 0)));

  const planned = months.filter((m) => m.salesBudget !== null);
  const salesPlannedTotal = total(planned.map((m) => m.sales));
  const budgetTotal = total(planned.map((m) => m.salesBudget as number));

  const statement: { label: string; value: number; kind?: "margin" | "bold" }[] = [
    { label: "Sales", value: periodGroup("6000") },
    { label: "Cost of goods sold", value: -periodGroup("6500") },
    { label: "Gross profit (trading)", value: periodTotal((m) => m.grossProfit), kind: "bold" },
    {
      label: "Gross margin %",
      value: periodTotal((m) => m.sales) ? periodTotal((m) => m.grossProfit) / periodTotal((m) => m.sales) : 0,
      kind: "margin",
    },
    { label: "Other income — 6105 credit notes", value: periodTotal((m) => m.creditNotes) },
    { label: "Other income — 6108 FOC", value: periodTotal((m) => m.freeOfCharge) },
    {
      label: "Other income — other accounts",
      value: periodTotal((m) => m.otherIncome - m.creditNotes - m.freeOfCharge),
    },
    { label: "Total other income", value: periodGroup("6100"), kind: "bold" },
    { label: "Sales discounts, rebates & shelf rent", value: -periodGroup("6200") },
    { label: "Staff cost", value: -periodGroup("7000") },
    {
      label: "Rent, general, selling, finance and depreciation",
      value: -periodGroup("7100", "7200", "7700", "7900", "8000"),
    },
    { label: "NET PROFIT", value: periodTotal((m) => m.netProfit), kind: "bold" },
  ];

  const supTotal = (key: "creditNotes" | "freeOfCharge" | "total" | "budget" | "difference") =>
    total(tradingSuppliers.map((r) => r[key]));

  return (
    <div>
      <div className="note">
        Budget vs actual, {range} {year}. Read from the database; amounts in QAR as reported in the P&amp;L.
      </div>

      <div className="ctl">
        <div className="bar-presets" role="group" aria-label="Period filter">
          <span className="bar-section-label">Period</span>
          <button
            type="button"
            className={`preset-btn ${wholePeriod ? "on" : ""}`}
            onClick={() => setSelected(-1)}
          >
            All ({range})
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
      </div>

      <KpiGrid items={kpiItems} />

      <div className="grid">
        <div className="card">
          <h3>Sales — Actual vs budget ({year})</h3>
          <ChartCanvas type="bar" data={charts.sales} options={BAR_OPTIONS} />
        </div>
        <div className="card">
          <h3>Gross profit — Actual vs budget ({year})</h3>
          <ChartCanvas type="bar" data={charts.grossProfit} options={BAR_OPTIONS} />
        </div>
        <div className="card">
          <h3>Supplier &amp; other income — Actual vs budget ({year})</h3>
          <ChartCanvas type="bar" data={charts.otherIncome} options={BAR_OPTIONS} />
        </div>
        <div className="card">
          <h3>Net profit — Actual ({year})</h3>
          <ChartCanvas type="bar" data={charts.netProfit} options={NET_OPTIONS} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>
          Monthly detail ({range}, QAR)
          <span className="note" style={{ fontWeight: 400, marginLeft: 8 }}>
            Click a month row to filter the KPIs above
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
                <th>Difference</th>
                <th>Achieved</th>
                <th>COGS actual</th>
                <th>6105 Other Inc.</th>
                <th>6108 FOC</th>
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
                    <td>{formatNumber(m.creditNotes)}</td>
                    <td>{formatNumber(m.freeOfCharge)}</td>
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
                <td>{formatNumber(periodTotal((m) => m.creditNotes))}</td>
                <td>{formatNumber(periodTotal((m) => m.freeOfCharge))}</td>
                <td className={periodTotal((m) => m.netProfit) < 0 ? "neg" : "pos"}>
                  {formatNumber(periodTotal((m) => m.netProfit))}
                </td>
                <td>{formatNumber(periodTotal((m) => m.cocaCola ?? 0))}</td>
                <td>{formatNumber(periodTotal((m) => m.netProfit + (m.cocaCola ?? 0)))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>Profit &amp; loss, year to date ({range}, QAR)</h3>
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th className="l">Measure</th>
                  <th>Actual</th>
                </tr>
              </thead>
              <tbody>
                {statement.map((r) => (
                  <tr key={r.label} className={r.kind === "bold" ? "v2td-tot-row" : undefined}>
                    <td className="l">{r.label}</td>
                    <td className={r.kind !== "margin" && r.value < 0 ? "neg" : undefined}>
                      {r.kind === "margin" ? percent(r.value) : formatNumber(r.value)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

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
          footer={`Total — 6105: ${formatNumber(supTotal("creditNotes"))} · 6108 FOC: ${formatNumber(supTotal("freeOfCharge"))} · Actual: ${formatNumber(supTotal("total"))} · Budget: ${formatNumber(supTotal("budget"))} · Diff: ${signed(supTotal("difference"))} QAR`}
        />
      </div>

      <div className="note">
        Brand-wise actual sales are not in the supplied files. Sales, cost, other income, channels and net profit come from the database. Gross profit budgets, Coca Cola income and the supplier table are a Jan–Oct snapshot of the supplied Excel files.
      </div>
    </div>
  );
}
