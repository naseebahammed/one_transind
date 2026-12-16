"use client";
import { useState } from "react";
import Link from "next/link";
import { tradingFindings, tradingSuppliers } from "@/lib/trading-dashboard-data";
import type { TradingMonth } from "@/lib/trading-pnl";

// Standalone design: its own colours and styles, not tied to the app theme. Every rule is scoped under .tdash.
const STYLE = `
.tdash{--bg:#fff;--card:#fff;--ink:#0b0b0b;--ink2:#52514e;--grid:#e6e5e0;--act:#2a78d6;--bud:#a8a79f;--neg:#e34948;--good:#006300;--bad:#b02a2a;--line:#e1e0da;
 background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,-apple-system,sans-serif;padding:24px 16px;border-radius:12px;position:relative;min-width:0}
.tdash *{box-sizing:border-box}.tdash main{max-width:1180px;margin:auto}
.tdash h1{margin:0;font-size:24px;color:var(--ink)}.tdash h2{font-size:15px;margin:0 0 10px;color:var(--ink)}.tdash .sub{color:var(--ink2);margin:4px 0 16px}
.tdash .back{color:var(--act);font-size:13px;text-decoration:none;display:inline-block;margin-bottom:10px}
.tdash .filters{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}
.tdash .filters button{font:inherit;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:6px;padding:5px 12px;cursor:pointer}
.tdash .filters button[aria-pressed=true]{background:var(--act);border-color:var(--act);color:#fff}
.tdash .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
.tdash .card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;min-width:0}
.tdash .k{color:var(--ink2)}.tdash .v{font-size:28px;font-weight:600}.tdash .s{color:var(--ink2);font-size:13px}.tdash .up{color:var(--good)}.tdash .dn{color:var(--bad)}
.tdash .tgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(440px,100%),1fr));gap:12px;margin-top:12px}
.tdash .leg{display:flex;gap:16px;font-size:12px;color:var(--ink2);margin-bottom:4px}.tdash .leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
.tdash svg{width:100%;height:auto;display:block}.tdash svg text{fill:var(--ink2);font-size:11px}.tdash .wide{margin-top:12px;overflow-x:auto}
.tdash table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.tdash th,.tdash td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap;color:var(--ink)}
.tdash th{color:var(--ink2);font-weight:500;font-size:12px}.tdash th:first-child,.tdash td:first-child{text-align:left}
.tdash tr.b td{font-weight:600}.tdash tr.sel td{background:color-mix(in srgb,var(--act) 14%,transparent)}
.tdash td.up{color:var(--good)}.tdash td.dn{color:var(--bad)}
.tdash li{margin-bottom:6px}
.tdash .tip{position:fixed;pointer-events:none;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:7px 10px;font-size:12px;box-shadow:0 4px 14px #0003;z-index:9;white-space:pre}
`;

type Month = TradingMonth;
type Series = { name: string; values: number[]; color: string };
type Tip = { x: number; y: number; text: string } | null;
const whole = (value: number) => Math.round(value).toLocaleString("en-US");
const millions = (value: number) => `${(value / 1e6).toFixed(2)}M`;
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const signed = (value: number) => `${value >= 0 ? "+" : ""}${whole(value)}`;
const total = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** Grouped bars, one group per month. Click a group to filter the page to that month. */
function Chart({ title, months, series, selected, onSelect, setTip }: { title: string; months: Month[]; series: Series[]; selected: number; onSelect: (i: number) => void; setTip: (t: Tip) => void }) {
  const width = 540, height = 240, left = 44, bottom = 22, top = 8;
  const all = series.flatMap((s) => s.values), high = Math.max(...all, 0), low = Math.min(...all, 0);
  const raw = (high - low) / 4, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((k) => k >= raw)!;
  const ceiling = Math.ceil(high / step) * step, floor = Math.floor(low / step) * step;
  const yOf = (value: number) => top + ((ceiling - value) / (ceiling - floor)) * (height - top - bottom);
  const group = (width - left) / months.length, barWidth = Math.min(18, (group - 10) / series.length - 2);
  const ticks: number[] = [];
  for (let value = floor; value <= ceiling + step / 2; value += step) ticks.push(value);
  return (
    <div className="card">
      <h2>{title}</h2>
      <div className="leg">
        {series.length > 1
          ? series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)
          : <><span><i style={{ background: "var(--act)" }} />Profit</span><span><i style={{ background: "var(--neg)" }} />Loss</span></>}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
        {ticks.map((value) => (
          <g key={value}>
            <line x1={left} x2={width} y1={yOf(value)} y2={yOf(value)} stroke="var(--grid)" />
            <text x={left - 6} y={yOf(value) + 4} textAnchor="end">{`${+(value / 1e6).toFixed(2)}M`}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const x0 = left + i * group + (group - series.length * (barWidth + 2)) / 2;
          const opacity = selected < 0 || selected === i ? 1 : 0.35;
          const text = `${m.month} 2026\n${series.map((s) => `${s.name}: ${whole(s.values[i])}`).join("\n")}${series.length === 2 ? `\nDifference: ${signed(series[0].values[i] - series[1].values[i])}` : ""}`;
          return (
            <g key={m.month}>
              {series.map((s, j) => {
                const value = s.values[i], zero = yOf(0), end = yOf(value);
                const color = value < 0 && series.length === 1 ? "var(--neg)" : s.color;
                return <rect key={s.name} x={x0 + j * (barWidth + 2)} y={Math.min(zero, end)} width={barWidth} height={Math.max(Math.abs(zero - end), 1)} rx={3} fill={color} opacity={opacity} />;
              })}
              <text x={left + i * group + group / 2} y={height - 6} textAnchor="middle">{m.month}</text>
              <rect x={left + i * group} y={0} width={group} height={height} fill="transparent" style={{ cursor: "pointer" }}
                onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, text })} onMouseLeave={() => setTip(null)}
                onClick={() => { setTip(null); onSelect(selected === i ? -1 : i); }} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function TradingDashboard({ months, pnlHref = "/finance/pnl" }: { months: Month[]; pnlHref?: string | null }) {
  const [selected, setSelected] = useState(-1); // -1 is the whole period, otherwise a month index
  const [tip, setTip] = useState<Tip>(null);
  if (!months.length) return <div className="tdash"><style>{STYLE}</style><main><p>No trading P&amp;L has been loaded for this year yet.</p></main></div>;
  const wholePeriod = selected < 0;
  const rows = wholePeriod ? months : [months[selected]];
  const range = `${months[0].month}–${months[months.length - 1].month}`;
  const column = (pick: (m: Month) => number) => months.map(pick);
  const sumOf = (pick: (m: Month) => number) => total(rows.map(pick));
  // Budgets exist only for some months, so a budget is compared with the actual of the same months.
  const compare = (actual: (m: Month) => number, budget: (m: Month) => number | null) => {
    const budgeted = rows.filter((m) => budget(m) !== null);
    return { count: budgeted.length, budget: total(budgeted.map((m) => budget(m) as number)), actual: total(budgeted.map(actual)) };
  };
  const netProfit = sumOf((m) => m.netProfit);
  const grossProfit = sumOf((m) => m.grossProfit), sales = sumOf((m) => m.sales);
  const margin = sales ? grossProfit / sales : 0;
  const marginCompare = compare((m) => m.grossProfit, (m) => (m.salesBudget === null || m.grossProfitBudget === null ? null : m.grossProfitBudget));
  const marginSales = compare((m) => m.sales, (m) => (m.salesBudget === null || m.grossProfitBudget === null ? null : m.salesBudget));
  const marginBudget = marginSales.budget ? marginCompare.budget / marginSales.budget : null;
  const tile = (label: string, actual: (m: Month) => number, budget: (m: Month) => number | null) => {
    const c = compare(actual, budget), value = sumOf(actual);
    return (
      <div className="card" key={label}>
        <div className="k">{label}</div><div className="v">{millions(value)}</div>
        {!c.count ? <div className="s">No monthly budget in files</div> : <>
          <div className="s">Budget {millions(c.budget)}{c.count < rows.length ? ` (${c.count} of ${rows.length} months)` : ""} · {percent(c.actual / c.budget)}</div>
          <div className={`s ${c.actual >= c.budget ? "up" : "dn"}`}>{c.actual >= c.budget ? "▲" : "▼"} {signed(c.actual - c.budget)}</div></>}
      </div>
    );
  };
  const pair = (actual: (m: Month) => number, budget: (m: Month) => number | null): Series[] => [
    { name: "Actual", values: column(actual), color: "var(--act)" },
    { name: "Budget", values: column((m) => budget(m) ?? 0), color: "var(--bud)" },
  ];
  const chartProps = { months, selected, onSelect: setSelected, setTip };
  const channels = [(m: Month) => m.cash, (m: Month) => m.credit, (m: Month) => m.card];
  const cocaMonths = rows.filter((m) => m.cocaCola !== null);
  const cocaCola = total(cocaMonths.map((m) => m.cocaCola as number));
  const supplier = (key: "creditNotes" | "freeOfCharge" | "total" | "budget" | "difference") => total(tradingSuppliers.map((r) => r[key]));
  const planned = months.filter((m) => m.salesBudget !== null);
  const salesTotal = total(planned.map((m) => m.sales)), budgetTotal = total(planned.map((m) => m.salesBudget as number));
  const periodTotal = (pick: (m: Month) => number) => total(months.map(pick));
  const periodGroup = (...codes: string[]) => periodTotal((m) => total(codes.map((code) => m.groups[code] ?? 0)));
  const statement: { label: string; value: number; kind?: "margin" | "bold" }[] = [
    { label: "Sales", value: periodGroup("6000") },
    { label: "Cost of goods sold", value: -periodGroup("6500") },
    { label: "Gross profit (trading)", value: periodTotal((m) => m.grossProfit), kind: "bold" },
    { label: "Gross margin %", value: periodTotal((m) => m.sales) ? periodTotal((m) => m.grossProfit) / periodTotal((m) => m.sales) : 0, kind: "margin" },
    { label: "Other income - 6105 credit notes", value: periodTotal((m) => m.creditNotes) },
    { label: "Other income - 6108 FOC", value: periodTotal((m) => m.freeOfCharge) },
    { label: "Other income - other accounts", value: periodTotal((m) => m.otherIncome - m.creditNotes - m.freeOfCharge) },
    { label: "Total other income", value: periodGroup("6100"), kind: "bold" },
    { label: "Sales discounts, rebates & shelf rent", value: -periodGroup("6200") },
    { label: "Staff cost", value: -periodGroup("7000") },
    { label: "Rent, general, selling, finance and depreciation", value: -periodGroup("7100", "7200", "7700", "7900", "8000") },
    { label: "NET PROFIT", value: periodTotal((m) => m.netProfit), kind: "bold" },
  ];
  return (
    <div className="tdash">
      <style>{STYLE}</style>
      <main>
        {pnlHref && <Link href={pnlHref} className="back">← Monthly P&amp;L</Link>}
        <h1>Transind Trading: Sales Dashboard 2026</h1>
        <div className="sub">Budget vs actual, {range}. Read from the database; amounts in QAR as reported in the P&amp;L.</div>
        <div className="filters" role="group" aria-label="Period">
          {[range, ...months.map((m) => m.month)].map((label, i) => (
            <button key={label} aria-pressed={i - 1 === selected} onClick={() => setSelected(i - 1)}>{label}</button>
          ))}
        </div>
        <div className="kpis">
          {tile("Sales", (m) => m.sales, (m) => m.salesBudget)}
          {tile("Gross profit", (m) => m.grossProfit, (m) => m.grossProfitBudget)}
          {tile("Other income", (m) => m.otherIncome, (m) => m.otherIncomeBudget)}
          {tile("Net profit", (m) => m.netProfit, () => null)}
          <div className="card"><div className="k">Income from Coca Cola</div><div className="v">{millions(cocaCola)}</div>{cocaMonths.length < rows.length && <div className="s">Excel snapshot covers {cocaMonths.length} of {rows.length} months</div>}</div>
          <div className="card"><div className="k">Net Profit with Coca Cola</div><div className="v">{millions(netProfit + cocaCola)}</div></div>
          <div className="card"><div className="k">Gross margin</div><div className="v">{percent(margin)}</div>
            {marginBudget === null ? <div className="s">No monthly budget in files</div> : <><div className="s">Budget {percent(marginBudget)}</div>
              <div className={`s ${marginCompare.actual / marginSales.actual >= marginBudget ? "up" : "dn"}`}>{marginCompare.actual / marginSales.actual >= marginBudget ? "▲" : "▼"} {((marginCompare.actual / marginSales.actual - marginBudget) * 100).toFixed(1)} points</div></>}</div>
        </div>
        <div className="tgrid">
          <Chart title="Sales" series={pair((m) => m.sales, (m) => m.salesBudget)} {...chartProps} />
          <Chart title="Gross profit" series={pair((m) => m.grossProfit, (m) => m.grossProfitBudget)} {...chartProps} />
          <Chart title="Supplier and other income" series={pair((m) => m.otherIncome, (m) => m.otherIncomeBudget)} {...chartProps} />
          <Chart title="Net profit (actual only)" series={[{ name: "Actual", values: column((m) => m.netProfit), color: "var(--act)" }]} {...chartProps} />
        </div>
        <div className="card wide"><h2>Monthly detail</h2><table>
          <thead><tr><th>Month</th><th>Cash 6020</th><th>Credit 6010</th><th>Card 6030</th><th>Sales actual</th><th>Sales budget</th><th>Difference</th><th>Achieved</th><th>COGS actual</th><th>6105-Other Income</th><th>6108 FOC</th><th>Net profit</th><th>Income from Coca Cola</th><th>Total with Coca Cola</th></tr></thead>
          <tbody>
            {months.map((m, i) => (
              <tr key={m.month} className={selected === i ? "sel" : undefined}>
                <td>{m.month}</td>{channels.map((pick, c) => <td key={c}>{whole(pick(m))}</td>)}
                <td>{whole(m.sales)}</td><td>{m.salesBudget === null ? "–" : whole(m.salesBudget)}</td>
                <td className={m.salesBudget !== null && m.sales < m.salesBudget ? "dn" : "up"}>{m.salesBudget === null ? "–" : signed(m.sales - m.salesBudget)}</td>
                <td>{m.salesBudget ? percent(m.sales / m.salesBudget) : "–"}</td><td>{whole(m.costOfGoods)}</td><td>{whole(m.creditNotes)}</td><td>{whole(m.freeOfCharge)}</td>
                <td className={m.netProfit < 0 ? "dn" : undefined}>{whole(m.netProfit)}</td>
                <td className={(m.cocaCola ?? 0) < 0 ? "dn" : undefined}>{m.cocaCola === null ? "–" : whole(m.cocaCola)}</td>
                <td className={m.cocaCola !== null && m.netProfit + m.cocaCola < 0 ? "dn" : undefined}>{m.cocaCola === null ? "–" : whole(m.netProfit + m.cocaCola)}</td>
              </tr>
            ))}
            <tr className="b"><td>Total</td>{channels.map((pick, c) => <td key={c}>{whole(total(months.map(pick)))}</td>)}
              <td>{whole(salesTotal)}</td><td>{whole(budgetTotal)}</td><td className={salesTotal < budgetTotal ? "dn" : "up"}>{signed(salesTotal - budgetTotal)}</td><td>{budgetTotal ? percent(salesTotal / budgetTotal) : "–"}</td>
              <td>{whole(total(column((m) => m.costOfGoods)))}</td><td>{whole(total(column((m) => m.creditNotes)))}</td><td>{whole(total(column((m) => m.freeOfCharge)))}</td><td>{whole(total(column((m) => m.netProfit)))}</td><td>{whole(total(column((m) => m.cocaCola ?? 0)))}</td><td>{whole(total(column((m) => m.netProfit + (m.cocaCola ?? 0))))}</td></tr>
          </tbody>
        </table></div>
        <div className="card wide"><h2>Profit and loss, year to date ({range})</h2><table>
          <thead><tr><th>Measure</th><th>Actual</th></tr></thead>
          <tbody>{statement.map((r) => (
            <tr key={r.label} className={r.kind === "bold" ? "b" : undefined}><td>{r.label}</td><td>{r.kind === "margin" ? percent(r.value) : whole(r.value)}</td></tr>
          ))}</tbody>
        </table></div>
        <div className="card wide"><h2>Supplier income by brand, Jan–Oct snapshot (accounts 6105 + 6108)</h2>
          <div className="s">Source: supplier file, which is 5,587 below the P&amp;L on 6105. Perfume budget is assumed to be Artemios.</div><table>
          <thead><tr><th>Brand</th><th>6105-Other Income</th><th>6108 FOC</th><th>Total actual</th><th>Budget</th><th>Difference</th></tr></thead>
          <tbody>
            {tradingSuppliers.map((r) => (
              <tr key={r.brand}><td>{r.brand}</td><td>{whole(r.creditNotes)}</td><td>{whole(r.freeOfCharge)}</td><td>{whole(r.total)}</td><td>{whole(r.budget)}</td><td className={r.difference >= 0 ? "up" : "dn"}>{signed(r.difference)}</td></tr>
            ))}
            <tr className="b"><td>Total</td><td>{whole(supplier("creditNotes"))}</td><td>{whole(supplier("freeOfCharge"))}</td><td>{whole(supplier("total"))}</td><td>{whole(supplier("budget"))}</td><td className="up">{signed(supplier("difference"))}</td></tr>
          </tbody>
        </table></div>
        <div className="card wide"><h2>Points to correct or confirm</h2>
          <ol>{tradingFindings.map((f) => <li key={f.title}><b>{f.title}: </b>{f.text}</li>)}</ol></div>
        <div className="s" style={{ marginTop: 12 }}>Brand-wise actual sales are not in the supplied files. Sales, cost, other income, channels and net profit come from the database. Gross profit budgets, Coca Cola income, the supplier table and the points above are a Jan–Oct snapshot of the supplied Excel files.</div>
      </main>
      {tip && <div className="tip" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.text}</div>}
    </div>
  );
}
