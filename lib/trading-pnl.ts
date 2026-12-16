// Monthly P&L of Transind Trading and Distribution, read from app.company_figures (section 'pnl') and the sales plan in app.brand_plan_months.
// Revenue is positive, costs negative, amounts in QAR. A month with no figure rows is not shown (not loaded yet).
import { MONTHS } from "./format.ts";
import { SECTOR } from "./org.ts";
import { tradingSnapshot } from "./trading-dashboard-data.ts";

export type TradingFigure = { month: number; main: string; line: string; value: number };
export type TradingMonth = {
  month: string;
  sales: number; salesBudget: number | null;
  costOfGoods: number; // shown as a positive cost
  grossProfit: number; grossProfitBudget: number | null;
  otherIncome: number; otherIncomeBudget: number | null;
  netProfit: number;
  cash: number; credit: number; card: number; creditNotes: number; freeOfCharge: number;
  cocaCola: number | null;
  /** Month total of each ledger group, keyed by its four-digit code ("6000", "6200", ...). Costs are negative. */
  groups: Record<string, number>;
};

const code = (text: string) => text.slice(0, 4);

/** Pure: figure rows and the monthly sales plan in, one entry per month that has figures out. */
export function buildTradingMonths(figures: TradingFigure[], plan: Map<number, number>, snapshot = tradingSnapshot): TradingMonth[] {
  const byMonth = new Map<number, TradingFigure[]>();
  for (const f of figures) byMonth.set(f.month, [...(byMonth.get(f.month) ?? []), f]);
  return [...byMonth.keys()].sort((a, b) => a - b).map((month) => {
    const rows = byMonth.get(month)!;
    const groups: Record<string, number> = {};
    for (const r of rows) groups[code(r.main)] = (groups[code(r.main)] ?? 0) + r.value;
    const line = (prefix: string) => rows.filter((r) => r.line.startsWith(prefix)).reduce((sum, r) => sum + r.value, 0);
    const sales = groups["6000"] ?? 0, costOfGoods = -(groups["6500"] ?? 0);
    const budget = snapshot.budget[month - 1];
    return {
      month: MONTHS[month - 1],
      sales, salesBudget: plan.get(month) ?? null,
      costOfGoods, grossProfit: sales - costOfGoods, grossProfitBudget: budget?.grossProfit ?? null,
      otherIncome: groups["6100"] ?? 0, otherIncomeBudget: budget?.otherIncome ?? null,
      netProfit: rows.reduce((sum, r) => sum + r.value, 0),
      cash: line("6020"), credit: line("6010"), card: line("6030"), creditNotes: line("6105"), freeOfCharge: line("6108"),
      cocaCola: snapshot.cocaCola[month - 1] ?? null,
      groups,
    };
  });
}

/** The trading company's months for a year, from the database. */
export async function loadTradingMonths(year: number): Promise<TradingMonth[]> {
  const { q } = await import("@/lib/db");
  const company = await q<{ id: number }>(`SELECT id FROM app.companies WHERE sector = $1 AND active = 1 ORDER BY id LIMIT 1`, [SECTOR.trading]);
  if (!company[0]) return [];
  const [figures, plan] = await Promise.all([
    q<TradingFigure>(
      `SELECT EXTRACT(month FROM period)::int AS month, main, line, SUM(value)::float8 AS value
       FROM app.company_figures WHERE company_id = $1 AND section = 'pnl' AND period >= make_date($2, 1, 1) AND period < make_date($2 + 1, 1, 1)
       GROUP BY 1, 2, 3`,
      [company[0].id, year],
    ),
    q<{ month: number; amount: number }>(`SELECT month, SUM(amount)::float8 AS amount FROM app.brand_plan_months WHERE year = $1 GROUP BY month`, [year]),
  ]);
  return buildTradingMonths(figures, new Map(plan.map((p) => [p.month, p.amount])));
}
