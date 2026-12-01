import { cacheLife, cacheTag } from "next/cache";
import { cleanText } from "@/lib/input-validation";
import { getPeriod } from "@/lib/period";
import { periodOf } from "@/lib/period-calc";
import { pg } from "@/lib/pg";
import { departmentsWithManual, readManualSales, salesWithManual } from "@/lib/manual-sales";
import { SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";
import { SALES_COLUMNS, withFinalizedDo } from "@/lib/sales-with-do";
import { salesTable } from "@/lib/server-config";

// Sales value = IN-DTS and IN-OT invoices plus CR credit notes (already negative), from app.sales_inv: every ERP row of those types, without tax (migrations 023, 033). Data starts 2026-08-09.
// Validated via salesTable() so only strict identifier syntax (schema.table or table) can ever be interpolated; trailing "s" is the table alias.
// Plus the departments typed in by hand in data/manual-sales.json (the ERP does not carry them).
const departments = () => departmentsWithManual();
const salesSource = async (withDo = false) => salesSourceOf(salesTable(), SALES_COLUMNS.lines, withDo);

export async function hasSalesView(
  view: "app.sales_daily" | "app.sales_daily_dims" | "app.sales_customer_daily" | "app.sales_salesman_daily" | "app.sales_doc_routes" | "app.sales_stats_monthly" | "app.sales_do" | "app.sales_item_daily" | "app.sales_returns_reasons",
): Promise<boolean> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const { rows: [row] } = await pg.query<{ reg: string | null }>(`SELECT to_regclass($1)::text AS reg`, [view]);
  return Boolean(row?.reg);
}

/** True when finalized DO lines should be added (Trading and Sales pass withDo): only where the sales source is app.sales_inv and app.sales_do exists. */
async function doEnabled(withDo: boolean): Promise<boolean> {
  return withDo && salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_do"));
}

async function latestDoDate(): Promise<string | null> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const { rows: [row] } = await pg.query<{ d: string | null }>(`SELECT MAX("DOC_DATE")::text AS d FROM app.sales_do`);
  return row?.d ?? null;
}

/** "This month" and its last day. With DOs, the latest DO date counts too, so DOs dated after the last posted day are not cut off. */
async function periodFor(withDo: boolean) {
  const posted = await getPeriod(salesTable());
  if (!(await doEnabled(withDo))) return posted;
  const postedDate = `${posted.cur}-${String(posted.day).padStart(2, "0")}`;
  const doDate = await latestDoDate();
  return doDate && doDate > postedDate ? periodOf(doDate) : posted;
}

/** Source for a rollup (or the full lines): the manual rows added, then the finalized DO lines when withDo. */
async function salesSourceOf(base: string, columns: readonly string[], withDo: boolean): Promise<string> {
  return (await doEnabled(withDo)) ? withFinalizedDo(salesWithManual(base), columns) : `${salesWithManual(base)} s`;
}

/** Compact daily rollup for summary queries (date, department, doc_type, net amount/cost); falls back to salesTable() if app.sales_daily is not present. */
async function summarySalesSource(withDo = false): Promise<string> {
  const base = salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_daily")) ? "app.sales_daily" : salesTable();
  return salesSourceOf(base, SALES_COLUMNS.summary, withDo);
}

/** Compact daily rollup by department, customer group, brand, and doc_type; falls back to salesTable() if app.sales_daily_dims is not present. */
async function dimsSalesSource(withDo = false): Promise<string> {
  const base = salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_daily_dims")) ? "app.sales_daily_dims" : salesTable();
  return salesSourceOf(base, SALES_COLUMNS.dims, withDo);
}

/** Compact daily rollup by customer and brand; falls back to salesTable() if app.sales_customer_daily is not present. */
async function customerSalesSource(withDo = false): Promise<string> {
  const base = salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_customer_daily")) ? "app.sales_customer_daily" : salesTable();
  return salesSourceOf(base, SALES_COLUMNS.customer, withDo);
}

/** Compact daily rollup by salesman, brand, department, category, and doc_type; falls back to salesTable() if app.sales_salesman_daily is not present. */
async function salesmanSalesSource(): Promise<string> {
  const base = salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_salesman_daily")) ? "app.sales_salesman_daily" : salesTable();
  return `${salesWithManual(base)} s`;
}

/** Daily rollup by brand and item (amount and quantity); falls back to salesTable() if app.sales_item_daily is not present. */
async function itemSalesSource(): Promise<string> {
  const base = salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_item_daily")) ? "app.sales_item_daily" : salesTable();
  return `${salesWithManual(base)} s`;
}

/** Document-level rollup by date, route, driver, customer, and doc_no; falls back to salesTable() if app.sales_doc_routes is not present. */
async function routeSalesSource(): Promise<string> {
  const base = salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_doc_routes")) ? "app.sales_doc_routes" : salesTable();
  return `${salesWithManual(base)} s`;
}
const clampMonth = (month: number) => (Number.isInteger(month) && month >= 0 && month <= 11 ? month : 0);
const TOP_ITEMS = 25;
const TOP_CUSTOMERS = 60;

// Date-range filters instead of to_char/EXTRACT on the column, so an index on DOC_DATE can be used. p is a "YYYY-MM-01" date parameter.
// `days` keeps only the first N days of the month, so the month still running is compared with the same days of other months (31 = the whole month).
// `months` is 1 for one month, 12 for a whole year (p = "YYYY-01-01", `days` then counts from 1 January).
const inMonth = (col: string, p: string, days = 31, months = 1) => `(${col} >= ${p}::date AND ${col} < LEAST((${p}::date + interval '${months} months')::date, ${p}::date + ${days}))`;
const inSpan = (col: string, days: number, months: number, ...ps: string[]) => "(" + ps.map((p) => inMonth(col, p, days, months)).join(" OR ") + ")";
const inMonths = (col: string, days: number, ...ps: string[]) => inSpan(col, days, 1, ...ps);
// January to month m (1-12) of year y; the last month only up to `days`.
const inYtd = (col: string, y: string, m: string, days = 31) => `(${col} >= make_date((${y})::int,1,1) AND ${col} < LEAST((make_date((${y})::int,(${m})::int,1) + interval '1 month')::date, make_date((${y})::int,(${m})::int,1) + ${days}))`;
// Days of the selected month to count: the month still running is cut at the latest data day, any other month is whole.
const daysOf = (period: { year: number; month: number; day: number }, month: number, year = period.year) => (month === period.month && year === period.year ? period.day : 31);
export type MonthPick = number | "all";
/** First month (0-11) and number of months a pick covers: one month or the whole year ("all"). */
const pickSpan = (month: MonthPick) => month === "all" ? { start: 0, months: 12 } : { start: clampMonth(month), months: 1 };
// Days to count for a month or the whole year: the span still running is cut at the latest data day so it compares with the same days of earlier years.
const spanDays = (period: { year: number; month: number; day: number }, month: MonthPick, year: number) => {
  if (typeof month === "number") return daysOf(period, month, year);
  return year === period.year ? Math.round((Date.UTC(year, period.month, period.day) - Date.UTC(year, 0, 1)) / 864e5) + 1 : 366;
};

export type Item = { name: string; value: number; lastMonth: number; units: number };
export type Brand = { name: string; value: number; lastMonth: number; items: Item[] };
type Hist = { year: number; month: number; value: number; cost: number; creditNotes: number };
type Cust = { id: string; name: string; category: string; group: string; months: number[]; ytd: number; mtd: number; lastMonth: number; brands: { name: string; value: number; lastMonth: number }[] };

/** Sales and cost per year and month, all history (full months; only the month still running is partial). */
async function getHistory(withDo = false): Promise<Hist[]> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const table = await summarySalesSource(withDo);
  const { rows } = await pg.query<Hist>(
    `SELECT EXTRACT(year FROM "DOC_DATE")::int AS year, EXTRACT(month FROM "DOC_DATE")::int AS month,
            SUM("NET_AMOUNT")::float8 AS value, SUM("NET_COST")::float8 AS cost,
            COALESCE(SUM("NET_AMOUNT") FILTER (WHERE "DOC_TYPE" = 'CR'), 0)::float8 AS "creditNotes"
     FROM ${table} GROUP BY 1,2 ORDER BY 1,2`);
  return rows;
}

/** The latest month (up to the latest data day) plus the current year's monthly totals; `beforeToDate` is the month before it over the same days. */
export async function getOverview(withDo = false) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const [table, { year, month, day, before }] = await Promise.all([summarySalesSource(withDo), periodFor(withDo)]);
  const [{ rows }, { rows: [prev] }] = await Promise.all([
    pg.query<Hist>(
      `SELECT EXTRACT(year FROM "DOC_DATE")::int AS year, EXTRACT(month FROM "DOC_DATE")::int AS month,
              SUM("NET_AMOUNT")::float8 AS value, SUM("NET_COST")::float8 AS cost,
              COALESCE(SUM("NET_AMOUNT") FILTER (WHERE "DOC_TYPE" = 'CR'), 0)::float8 AS "creditNotes"
       FROM ${table} WHERE ${inYtd('"DOC_DATE"', "$1", "$2")} GROUP BY 1,2 ORDER BY 1,2`, [year, month + 1]),
    pg.query<{ v: number | null }>(
      `SELECT SUM("NET_AMOUNT")::float8 AS v FROM ${table} WHERE ${inMonth('"DOC_DATE"', "$1", day)}`, [`${before}-01`]),
  ]);
  const months = Array.from({ length: month + 1 }, (_, i) => rows.find((h) => h.month === i + 1) ?? { year: year, month: i + 1, value: 0, cost: 0, creditNotes: 0 });
  return { year, month, day, months, beforeToDate: prev?.v ?? 0 };
}

/** Brands and their top items for the latest month (up to the latest data day) and the same days of the month before. */
export async function getOverviewBrands() {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const table = await itemSalesSource(); // two months of brand and item sums: the item rollup, not the ~8M invoice lines
  const { cur, before, day } = await getPeriod(salesTable());
  const curStart = `${cur}-01`, beforeStart = `${before}-01`;
  const { rows } = await pg.query<{ k: string; b: string; i: string; v: number; u: number }>(
    `SELECT (CASE WHEN "DOC_DATE" >= $1::date THEN $1 ELSE $2 END)::text AS k, COALESCE("BRAND",'-') AS b, COALESCE("ITEM_NAME",'-') AS i,
            SUM("NET_AMOUNT")::float8 AS v, COALESCE(SUM("QTY_PCS"),0)::float8 AS u FROM ${table}
     WHERE ${inMonths('"DOC_DATE"', day, "$1", "$2")} GROUP BY 1,2,3`, [curStart, beforeStart]);
  const brands = new Map<string, { name: string; value: number; lastMonth: number; items: Map<string, Item> }>();
  for (const r of rows) {
    const b = brands.get(r.b) ?? { name: r.b, value: 0, lastMonth: 0, items: new Map() };
    const it = b.items.get(r.i) ?? { name: r.i, value: 0, lastMonth: 0, units: 0 };
    if (r.k === curStart) { b.value += r.v; it.value += r.v; it.units += r.u; } else { b.lastMonth += r.v; it.lastMonth += r.v; }
    b.items.set(r.i, it); brands.set(r.b, b);
  }
  const tree: Brand[] = [...brands.values()].filter((b) => b.value || b.lastMonth).map((b) => {
    const items = [...b.items.values()].filter((x) => x.value || x.lastMonth).sort((a, c) => c.value - a.value);
    const top = items.slice(0, TOP_ITEMS), rest = items.slice(TOP_ITEMS);
    if (rest.length) top.push({ name: `Other (${rest.length} items)`, value: rest.reduce((a, x) => a + x.value, 0), lastMonth: rest.reduce((a, x) => a + x.lastMonth, 0), units: rest.reduce((a, x) => a + x.units, 0) });
    return { name: b.name, value: b.value, lastMonth: b.lastMonth, items: top };
  }).sort((a, c) => c.value - a.value);

  return tree;
}

/** Top customers by year-to-date sales, with monthly series and brand split for the latest month (up to the latest data day). */
export async function getCustomers(pickYear?: number, pickMonth?: number) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const [table, latest] = await Promise.all([customerSalesSource(), getPeriod(salesTable())]);
  let { year, month, day } = latest;
  // Another month (past, or current calendar month before data arrives) is shown whole, not cut at the latest data day.
  const targetYear = pickYear ?? year;
  const targetMonth = pickMonth ?? month;
  if (targetYear !== year || targetMonth !== month) {
    year = targetYear;
    month = targetMonth;
    day = 31;
  }
  const monthKey = (y: number, m: number) => `${y + Math.floor(m / 12)}-${String((m % 12 + 12) % 12 + 1).padStart(2, "0")}`;
  const cur = monthKey(year, month), before = monthKey(year, month - 1);
  const curStart = `${cur}-01`, beforeStart = `${before}-01`;
  // vd = the month's first `day` days, so last month is compared over the same days as this month.
  const { rows } = await pg.query<{ id: string; name: string; cat: string; grp: string; m: number; v: number; vd: number }>(
    `SELECT "CUST_NO" AS id, MAX("CUST_NAME") AS name, MAX("CUST_CATEGORY") AS cat, MAX("GROUP_NAME") AS grp,
            EXTRACT(month FROM "DOC_DATE")::int AS m, SUM("NET_AMOUNT")::float8 AS v,
            COALESCE(SUM("NET_AMOUNT") FILTER (WHERE EXTRACT(day FROM "DOC_DATE") <= $3), 0)::float8 AS vd
     FROM ${table} WHERE ${inYtd('"DOC_DATE"', "$1", "$2")} GROUP BY 1,5`, [year, month + 1, day]);
  const byId = new Map<string, Cust>();
  for (const r of rows) {
    const c = byId.get(r.id) ?? { id: r.id, name: r.name ?? r.id, category: r.cat ?? "", group: r.grp ?? "", months: Array(month + 1).fill(0), ytd: 0, mtd: 0, lastMonth: 0, brands: [] };
    c.months[r.m - 1] = r.v; c.ytd += r.v;
    if (r.m - 1 === month) c.mtd = r.v;
    if (r.m - 1 === month - 1) c.lastMonth = r.vd;
    byId.set(r.id, c);
  }
  const top = [...byId.values()].sort((a, b) => b.ytd - a.ytd).slice(0, TOP_CUSTOMERS);
  const { rows: br } = await pg.query<{ id: string; k: string; b: string; v: number }>(
    `SELECT "CUST_NO" AS id, (CASE WHEN "DOC_DATE" >= $2::date THEN $2 ELSE $3 END)::text AS k, COALESCE("BRAND",'-') AS b, SUM("NET_AMOUNT")::float8 AS v
     FROM ${table} WHERE "CUST_NO" = ANY($1) AND ${inMonths('"DOC_DATE"', day, "$2", "$3")} GROUP BY 1,2,3`, [top.map((c) => c.id), curStart, beforeStart]);
  const idx = new Map(top.map((c) => [c.id, c]));
  const tmp = new Map<string, Map<string, { name: string; value: number; lastMonth: number }>>();
  for (const r of br) {
    const m = tmp.get(r.id) ?? new Map<string, { name: string; value: number; lastMonth: number }>();
    const b = m.get(r.b) ?? { name: r.b, value: 0, lastMonth: 0 };
    if (r.k === curStart) b.value += r.v;
    else { b.lastMonth += r.v; if (month === 0) idx.get(r.id)!.lastMonth += r.v; }
    m.set(r.b, b); tmp.set(r.id, m);
  }
  for (const [id, m] of tmp) idx.get(id)!.brands = [...m.values()].filter((b) => b.value || b.lastMonth).sort((a, b) => b.value - a.value);
  return { year, month, latest: { year: latest.year, month: latest.month }, customers: top, customerCount: byId.size };
}

const DIMENSIONS = {
  dept: { label: "Department", sql: `COALESCE(d.department_name, s."DEPT_CODE", '-')`, join: `LEFT JOIN ${departments()} d ON d.department_code = s."DEPT_CODE"` },
  brand: { label: "Brand", sql: `COALESCE(s."BRAND", '-')`, join: "" },
  supplier: { label: "Supplier", sql: `COALESCE(s."SUPPLIER_NAME", '-')`, join: "" },
  category: { label: "Customer category", sql: `COALESCE(s."CUST_CATEGORY", '-')`, join: "" },
  group: { label: "Customer group", sql: `COALESCE(s."GROUP_NAME", '-')`, join: "" },
  salesman: { label: "Salesman", sql: `COALESCE(s."SMAN_NAME", '-')`, join: "" },
} as const;
type Dim = keyof typeof DIMENSIONS;
export type Row = { key: string; value: number; cost: number; creditNotes: number; lastMonth: number };

const ymOf = (y: number, m: number) => `${y + Math.floor(m / 12)}-${String((((m % 12) + 12) % 12) + 1).padStart(2, "0")}-01`;

/** One month of sales split by a dimension, with cost, credit notes and the previous month's sales. */
export async function getBreakdown(month: MonthPick, by: Dim, pickYear?: number, withDo = false) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const table = await salesSource(withDo);
  // The salesman rollup has no DO twin, so salesman and category read the full lines when DOs are added.
  const dimTable =
    by === "dept"
      ? await summarySalesSource(withDo)
      : by === "brand" || by === "group"
        ? await dimsSalesSource(withDo)
        : (by === "salesman" || by === "category") && !(await doEnabled(withDo))
          ? await salesmanSalesSource()
          : table;
  const { start: safeMonth, months } = pickSpan(month);
  const period = await periodFor(withDo), year = pickYear ?? period.year, days = spanDays(period, month, year);
  const cur = ymOf(year, safeMonth), before = months === 12 ? ymOf(year - 1, 0) : ymOf(year, safeMonth - months), d = DIMENSIONS[by];
  const [{ rows }, { rows: [n] }] = await Promise.all([
    pg.query<{ k: string; ym: string; v: number; c: number; cr: number }>(
      `SELECT ${d.sql} AS k, (CASE WHEN s."DOC_DATE" >= $1::date THEN $1 ELSE $2 END)::text AS ym, SUM(s."NET_AMOUNT")::float8 AS v, SUM(s."NET_COST")::float8 AS c,
              COALESCE(SUM(s."NET_AMOUNT") FILTER (WHERE s."DOC_TYPE" = 'CR'), 0)::float8 AS cr
       FROM ${dimTable} ${d.join} WHERE ${inSpan('s."DOC_DATE"', days, months, "$1", "$2")} GROUP BY 1,2`, [cur, before]),
    pg.query<{ customers: number; items: number }>(
      `SELECT COUNT(DISTINCT "CUST_NO")::int AS customers, COUNT(DISTINCT "ITEM_CODE")::int AS items FROM ${table} WHERE ${inMonth('"DOC_DATE"', "$1", days, months)}`, [cur]),
  ]);
  const map = new Map<string, Row>();
  for (const r of rows) {
    const x = map.get(r.k) ?? { key: r.k, value: 0, cost: 0, creditNotes: 0, lastMonth: 0 };
    if (r.ym === cur) { x.value = r.v; x.cost = r.c; x.creditNotes = r.cr; } else x.lastMonth = r.v;
    map.set(r.k, x);
  }
  return { year, rows: [...map.values()].filter((r) => r.value || r.lastMonth).sort((a, b) => b.value - a.value), customers: n.customers, items: n.items, doIncluded: await doEnabled(withDo) };
}

/** Delivery routes and drivers for one month, from the sales documents (no fleet or warehouse source exists). */
export async function getRoutes(month: number) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const safeMonth = clampMonth(month);
  const [table, period] = await Promise.all([routeSalesSource(), getPeriod(salesTable())]);
  const { year } = period, days = daysOf(period, safeMonth);
  const cur = ymOf(year, safeMonth), before = ymOf(year, safeMonth - 1);
  const [{ rows: routes }, { rows: drivers }, { rows: [reach] }] = await Promise.all([
    pg.query<{ k: string; ym: string; v: number; drivers: number; docs: number }>(
      `SELECT COALESCE("ROUTE_DESC",'-') AS k, (CASE WHEN "DOC_DATE" >= $1::date THEN $1 ELSE $2 END)::text AS ym, SUM("NET_AMOUNT")::float8 AS v,
              COUNT(DISTINCT "DRIVER_NAME")::int AS drivers, COUNT(DISTINCT "DOC_NO")::int AS docs
       FROM ${table} WHERE ${inMonths('"DOC_DATE"', days, "$1", "$2")} GROUP BY 1,2`, [cur, before]),
    pg.query<{ name: string; value: number; customers: number; docs: number }>(
      `SELECT "DRIVER_NAME" AS name, SUM("NET_AMOUNT")::float8 AS value, COUNT(DISTINCT "CUST_NO")::int AS customers, COUNT(DISTINCT "DOC_NO")::int AS docs
       FROM ${table} WHERE ${inMonth('"DOC_DATE"', "$1", days)} AND "DRIVER_NAME" IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 20`, [cur]),
    pg.query<{ outletsReached: number; activeDrivers: number }>(
      `SELECT COUNT(DISTINCT "CUST_NO") FILTER (WHERE "DRIVER_NAME" IS NOT NULL)::int AS "outletsReached",
              COUNT(DISTINCT "DRIVER_NAME")::int AS "activeDrivers"
       FROM ${table} WHERE ${inMonth('"DOC_DATE"', "$1", days)}`, [cur]),
  ]);
  const map = new Map<string, { key: string; value: number; lastMonth: number; drivers: number; docs: number }>();
  for (const r of routes) {
    const x = map.get(r.k) ?? { key: r.k, value: 0, lastMonth: 0, drivers: 0, docs: 0 };
    if (r.ym === cur) { x.value = r.v; x.drivers = r.drivers; x.docs = r.docs; } else x.lastMonth = r.v;
    map.set(r.k, x);
  }
  return {
    year,
    routes: [...map.values()].filter((r) => r.value || r.lastMonth).sort((a, b) => b.value - a.value),
    drivers,
    outletsReached: reach?.outletsReached ?? 0,
    activeDrivers: reach?.activeDrivers ?? 0,
  };
}

export type DrillRow = { key: string; label: string; sub: string; value: number; lastMonth: number; lastYear: number; twoYearsAgo: number; cost: number; units: number };
const LEVELS = {
  p: [
    { key: `COALESCE(s."DEPT_CODE",'-')`, label: `MAX(COALESCE(d.department_name, s."DEPT_CODE", '-'))`, sub: `COUNT(DISTINCT s."ITEM_CODE") FILTER (WHERE cur) || ' items · ' || COUNT(DISTINCT s."CUST_NO") FILTER (WHERE cur) || ' customers'` },
    { key: `COALESCE(s."BRAND",'-')`, label: `MAX(COALESCE(s."BRAND",'-'))`, sub: `COUNT(DISTINCT s."ITEM_CODE") FILTER (WHERE cur) || ' items · ' || COUNT(DISTINCT s."CUST_NO") FILTER (WHERE cur) || ' customers'` },
    { key: `COALESCE(s."ITEM_CODE",'-')`, label: `MAX(COALESCE(s."ITEM_NAME",'-'))`, sub: `MAX(s."ITEM_CODE")` },
  ],
  c: [
    { key: `COALESCE(s."GROUP_NAME",'-')`, label: `MAX(COALESCE(s."GROUP_NAME",'-'))`, sub: `COUNT(DISTINCT s."CUST_NO") FILTER (WHERE cur) || ' branches'` },
    { key: `COALESCE(s."CUST_NO",'-')`, label: `MAX(COALESCE(s."CUST_NAME",'-'))`, sub: `MAX(s."CUST_NO")` },
    { key: `COALESCE(s."BRAND",'-')`, label: `MAX(COALESCE(s."BRAND",'-'))`, sub: `COUNT(DISTINCT s."ITEM_CODE") FILTER (WHERE cur) || ' items'` },
    { key: `COALESCE(s."ITEM_CODE",'-')`, label: `MAX(COALESCE(s."ITEM_NAME",'-'))`, sub: `MAX(s."ITEM_CODE")` },
  ],
} as const;

/** One level of a drill-down for a month: p = department > brand > item, c = customer group > customer > brand > item. */
export async function getDrill(month: MonthPick, kind: "p" | "c", path: string[], depts: string[] = [], pickYear?: number, withDo = false) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const useSummaryP = kind === "p" && path.length === 0 && salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_daily"));
  const useDimsP = !useSummaryP && kind === "p" && path.length === 1 && salesTable() === "app.sales_inv" && (await hasSalesView("app.sales_daily_dims"));
  const fastRollupP = useSummaryP || useDimsP;
  const table = useSummaryP
    ? await summarySalesSource(withDo)
    : useDimsP
      ? await dimsSalesSource(withDo)
      : kind === "c" && path.length <= 1
        ? await customerSalesSource(withDo)
        : await salesSource(withDo);
  const { start: safeMonth, months } = pickSpan(month);
  const safeDepts = depts.map((d) => cleanText(d, 40));
  const period = await periodFor(withDo), year = pickYear ?? period.year, days = spanDays(period, month, year);
  const ym = [ymOf(year, safeMonth), months === 12 ? ymOf(year - 1, 0) : ymOf(year, safeMonth - months), ymOf(year - 1, safeMonth), ymOf(year - 2, safeMonth)];
  if (path.length >= LEVELS[kind].length) return []; // a path as deep as the leaf level (or deeper, e.g. from a hand-edited URL) has no children
  const level = LEVELS[kind][path.length];
  const params: (string | string[])[] = [...ym];
  const where = path.map((p, i) => { params.push(cleanText(p, 120)); return `${LEVELS[kind][i].key}::text = $${params.length}`; });
  // A sector's departments: no departments at all means "no filter", so callers must not pass an empty sector.
  if (safeDepts.length && kind === "p" && !path.length) { params.push(safeDepts); where.push(`COALESCE(s."DEPT_CODE",'-')::text = ANY($${params.length})`); }
  const curSql = inMonth('s."DOC_DATE"', "$1", days, months);
  const subSql = fastRollupP ? `''::text` : level.sub.replaceAll("cur", curSql);
  const unitsSql = fastRollupP ? `0::float8` : `COALESCE(SUM(s."QTY_PCS") FILTER (WHERE ${curSql}),0)::float8`;
  const join = kind === "p" && !path.length ? `LEFT JOIN ${departments()} d ON d.department_code = s."DEPT_CODE"` : "";
  const { rows } = await pg.query<DrillRow>(
    `SELECT ${level.key} AS key, ${level.label} AS label, ${subSql} AS sub,
            COALESCE(SUM(s."NET_AMOUNT") FILTER (WHERE ${curSql}),0)::float8 AS value,
            COALESCE(SUM(s."NET_AMOUNT") FILTER (WHERE ${inMonth('s."DOC_DATE"', "$2", days, months)}),0)::float8 AS "lastMonth",
            COALESCE(SUM(s."NET_AMOUNT") FILTER (WHERE ${inMonth('s."DOC_DATE"', "$3", days, months)}),0)::float8 AS "lastYear",
            COALESCE(SUM(s."NET_AMOUNT") FILTER (WHERE ${inMonth('s."DOC_DATE"', "$4", days, months)}),0)::float8 AS "twoYearsAgo",
            COALESCE(SUM(s."NET_COST") FILTER (WHERE ${curSql}),0)::float8 AS cost,
            ${unitsSql} AS units
     FROM ${table} ${join}
     WHERE ${inSpan('s."DOC_DATE"', days, months, "$1", "$2", "$3", "$4")}${where.length ? " AND " + where.join(" AND ") : ""}
     GROUP BY 1 ORDER BY value DESC`, params);
  return rows.filter((r) => r.value || r.lastMonth || r.lastYear || r.twoYearsAgo || r.cost);
}

async function getDrillLabel(kind: "p" | "c", depth: number, rawKey: string): Promise<string> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const safeKey = cleanText(rawKey, 120);
  if (!safeKey || safeKey === "-") return safeKey || "-";
  if (kind === "p" && depth === 0) {
    const { rows: [row] } = await pg.query<{ label: string }>(
      `SELECT department_name AS label FROM ${departments()} d WHERE department_code = $1 LIMIT 1`,
      [safeKey],
    );
    return row?.label || safeKey;
  }
  if (kind === "c" && depth === 1) {
    const table = await customerSalesSource();
    const { rows: [row] } = await pg.query<{ label: string }>(
      `SELECT "CUST_NAME" AS label FROM ${table} WHERE "CUST_NO" = $1 AND "CUST_NAME" IS NOT NULL LIMIT 1`,
      [safeKey],
    );
    return row?.label || safeKey;
  }
  if ((kind === "p" && depth === 2) || (kind === "c" && depth === 3)) {
    const table = await salesSource();
    const { rows: [row] } = await pg.query<{ label: string }>(
      `SELECT "ITEM_NAME" AS label FROM ${table} WHERE "ITEM_CODE" = $1 AND "ITEM_NAME" IS NOT NULL LIMIT 1`,
      [safeKey],
    );
    return row?.label || safeKey;
  }
  return safeKey;
}

/** Label of each node along a drill path, for breadcrumbs. */
export async function getDrillLabels(_month: MonthPick, kind: "p" | "c", path: string[]) {
  return Promise.all(path.map((k, i) => getDrillLabel(kind, i, k)));
}

/** Monthly sales per year (all years), optionally for a list of departments (one department, or all of a sector's). */
export async function getMonthly(depts: string[] = [], withDo = false) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const safeDepts = depts.map((d) => cleanText(d, 40));
  if (!safeDepts.length) return (await getHistory(withDo)).map(({ year, month, value }) => ({ year, month, value }));
  const table = await summarySalesSource(withDo);
  const { rows } = await pg.query<{ year: number; month: number; value: number }>(
    `SELECT EXTRACT(year FROM "DOC_DATE")::int AS year, EXTRACT(month FROM "DOC_DATE")::int AS month, SUM("NET_AMOUNT")::float8 AS value
     FROM ${table} WHERE COALESCE("DEPT_CODE",'-') = ANY($1) GROUP BY 1,2 ORDER BY 1,2`, [safeDepts]);
  return rows;
}

/** Department list with year-to-date sales, cost and previous-year YTD up to the same day of the latest month. */
export async function getSectors() {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const [table, { year, month, day }] = await Promise.all([summarySalesSource(), getPeriod(salesTable())]);
  const thisYear = `s."DOC_DATE" >= make_date(($1)::int,1,1)`;
  const { rows } = await pg.query<{ key: string; label: string; value: number; cost: number; lastYear: number }>(
    `SELECT COALESCE(s."DEPT_CODE",'-') AS key, MAX(COALESCE(d.department_name, s."DEPT_CODE", '-')) AS label,
            COALESCE(SUM(s."NET_AMOUNT") FILTER (WHERE ${thisYear}),0)::float8 AS value,
            COALESCE(SUM(s."NET_COST") FILTER (WHERE ${thisYear}),0)::float8 AS cost,
            COALESCE(SUM(s."NET_AMOUNT") FILTER (WHERE NOT (${thisYear})),0)::float8 AS "lastYear"
     FROM ${table} LEFT JOIN ${departments()} d ON d.department_code = s."DEPT_CODE"
     WHERE (${inYtd('s."DOC_DATE"', "$2", "$3", day)} OR ${inYtd('s."DOC_DATE"', "$2 - 1", "$3", day)}) GROUP BY 1 ORDER BY value DESC`, [year, year, month + 1]);
  return rows.filter((r) => r.value || r.lastYear);
}

/** Per group or brand: sales, cost, items and customers for one month. */
export async function getStats(month: MonthPick, by: "group" | "brand", pickYear?: number, withDo = false) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const { start: safeMonth, months } = pickSpan(month);
  const period = await periodFor(withDo), year = pickYear ?? period.year;
  const monthStart = ymOf(year, safeMonth);
  // Single-month reads hit the tiny pre-aggregated app.sales_stats_monthly view instead of scanning ~8M sales_inv rows.
  if (months === 1 && salesTable() === "app.sales_inv" && !(await doEnabled(withDo)) && (await hasSalesView("app.sales_stats_monthly"))) {
    const { rows } = await pg.query<{ key: string; value: number; cost: number; items: number; customers: number }>(
      `SELECT key AS key, value::float8 AS value, cost::float8 AS cost, items::int AS items, customers::int AS customers
       FROM app.sales_stats_monthly WHERE month = $1::date AND kind = $2 ORDER BY value DESC`,
      [monthStart, by],
    );
    const ymPrefix = monthStart.slice(0, 7);
    const manual = readManualSales().filter((r) => r.date.startsWith(ymPrefix));
    if (manual.length) {
      const mVal = manual.reduce((a, r) => a + r.value, 0);
      const mCost = manual.reduce((a, r) => a + r.cost, 0);
      const dash = rows.find((r) => r.key === "-");
      if (dash) { dash.value += mVal; dash.cost += mCost; }
      else rows.push({ key: "-", value: mVal, cost: mCost, items: 0, customers: 0 });
      rows.sort((a, b) => b.value - a.value);
    }
    return rows;
  }
  const table = await salesSource(withDo);
  const col = by === "group" ? `COALESCE("GROUP_NAME",'-')` : `COALESCE("BRAND",'-')`;
  const { rows } = await pg.query<{ key: string; value: number; cost: number; items: number; customers: number }>(
    `SELECT ${col} AS key, SUM("NET_AMOUNT")::float8 AS value, SUM("NET_COST")::float8 AS cost,
            COUNT(DISTINCT "ITEM_CODE")::int AS items, COUNT(DISTINCT "CUST_NO")::int AS customers
     FROM ${table} WHERE ${inMonth('"DOC_DATE"', "$1", spanDays(period, month, year), months)} GROUP BY 1 ORDER BY value DESC`, [monthStart]);
  return rows;
}

/** Salesmen with sales for one month. */
export async function getSalesmen(month: number) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const table = await salesSource();
  const safeMonth = clampMonth(month);
  const period = await getPeriod(salesTable()), { year } = period;
  const { rows } = await pg.query<{ name: string; value: number; customers: number; docs: number }>(
    `SELECT "SMAN_NAME" AS name, SUM("NET_AMOUNT")::float8 AS value, COUNT(DISTINCT "CUST_NO")::int AS customers, COUNT(DISTINCT "DOC_NO")::int AS docs
     FROM ${table} WHERE ${inMonth('"DOC_DATE"', "$1", daysOf(period, safeMonth))} AND "SMAN_NAME" IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 12`, [ymOf(year, safeMonth)]);
  return rows;
}

/** Total sales and credit notes for one period, optionally narrowed to a list of department codes. */
export async function getSalesReturns(month: MonthPick, depts: string[] = [], pickYear?: number, withDo = false) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const { start: safeMonth, months } = pickSpan(month);
  const safeDepts = depts.map((d) => cleanText(d, 40));
  const [table, period] = await Promise.all([summarySalesSource(withDo), periodFor(withDo)]);
  const year = pickYear ?? period.year, days = spanDays(period, month, year);
  const params: (string | string[])[] = [ymOf(year, safeMonth)];
  let deptWhere = "";
  if (safeDepts.length) {
    params.push(safeDepts);
    deptWhere = ` AND COALESCE("DEPT_CODE",'-') = ANY($2)`;
  }
  const { rows: [row] } = await pg.query<{ sales: number; creditNotes: number }>(
    `SELECT COALESCE(SUM("NET_AMOUNT"), 0)::float8 AS sales,
            COALESCE(SUM("NET_AMOUNT") FILTER (WHERE "DOC_TYPE" = 'CR'), 0)::float8 AS "creditNotes"
     FROM ${table} WHERE ${inMonth('"DOC_DATE"', "$1", days, months)}${deptWhere}`,
    params,
  );
  return { sales: row?.sales ?? 0, creditNotes: row?.creditNotes ?? 0 };
}
