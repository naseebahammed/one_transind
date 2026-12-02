import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife, cacheTag } from "next/cache";
import { pg } from "@/lib/pg";
import { BRAND_BUDGET_CACHE_TAG } from "@/lib/brand-budget-records";
import { SUPPLIER_AGEING_CACHE_TAG } from "@/lib/supplier-ageing-records";
import { REPORTS_CACHE_TAG } from "@/lib/reports";
import { SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";
import type {
  ArRow,
  CurrentMonthSummary,
  FinData,
  OtherData,
  StockAgeingRow,
  StockAgeingSnapshot,
  StockPositionRow,
  SupplierPayableRow,
  SupplierPayablesData,
  SupplierPayablesSnapshot,
} from "@/app/v2/trading-distribution/_lib/types";

const BUNDLED_DIR = join(process.cwd(), "data", "v2", "data");

async function readBundledJson<T>(file: string): Promise<T> {
  const raw = await readFile(join(BUNDLED_DIR, file), "utf8");
  return JSON.parse(raw) as T;
}

const DEPT_COMPANY_LABEL: Record<string, string> = {
  FDD: "Food & Beverages",
  FNB: "Food & Beverages",
  FRZ: "Frozen",
  HRC: "Horeca",
  NFD: "Non-Food",
  PET: "Pet Food",
  EGG: "Albadia Egg",
};

function classifyLegalCase(
  groupName: string,
  stopCredit: string,
  customerName: string,
): { isLegal: number; party: string; basis: string } {
  const grpUpper = groupName.toUpperCase();
  const stopUpper = stopCredit.toUpperCase();
  const nameUpper = customerName.toUpperCase();

  if (stopUpper.includes("COURT") || grpUpper.includes("LEGAL")) {
    if (grpUpper.includes("GRANDMART")) return { isLegal: 1, party: "GRANDMART (group)", basis: "Court case" };
    if (grpUpper.includes("LOGIC")) return { isLegal: 1, party: "LOGIC GROUP", basis: "Court case" };
    return { isLegal: 1, party: customerName || groupName || "Legal case", basis: "Court case" };
  }
  if (nameUpper.includes("SOUQ AL BALADI") || grpUpper.includes("SOUQ AL BALADI")) {
    return { isLegal: 1, party: "SOUQ AL BALADI", basis: "Added as legal" };
  }
  if (nameUpper.includes("NEW ZAD FOOD") || grpUpper.includes("NEW ZAD")) {
    return { isLegal: 1, party: "NEW ZAD FOOD CENTER", basis: "Added as legal" };
  }
  if (nameUpper.includes("MIRA FOOD") || grpUpper.includes("MIRA FOOD")) {
    return { isLegal: 1, party: "MIRA FOOD CENTER", basis: "Added as legal" };
  }
  return { isLegal: 0, party: "", basis: "" };
}

function cleanAccountant(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.includes("@")) {
    const prefix = trimmed.split("@")[0];
    return prefix.charAt(0).toUpperCase() + prefix.slice(1).toLowerCase();
  }
  return trimmed;
}

/** Loads 90-day average daily sales (pcs) per item code from app.sales_item_daily. */
async function loadItemDailyRates(): Promise<Map<string, number>> {
  const rates = new Map<string, number>();
  try {
    const { rows } = await pg.query<{ code: string; rate: number }>(
      `WITH latest AS (SELECT max("DOC_DATE") AS d FROM app.sales_item_daily)
       SELECT "ITEM_CODE"::text AS code, (SUM("QTY_PCS") / 90.0)::float8 AS rate
       FROM app.sales_item_daily, latest
       WHERE latest.d IS NOT NULL AND "DOC_DATE" > latest.d - interval '90 days' AND "DOC_DATE" <= latest.d
       GROUP BY 1`,
    );
    for (const r of rows) {
      if (r.code) rates.set(r.code.trim(), Number(r.rate) || 0);
    }
  } catch {
    // Fallback gracefully if view is unavailable
  }
  return rates;
}

/** Builds OtherData by connecting AR Ageing, Stock Position, and Stock Ageing to PostgreSQL, keeping JSON for Fleet/TTD and any missing metadata. */
export async function loadV2OtherData(): Promise<OtherData> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("minutes");

  const base = await readBundledJson<OtherData>("other.json");
  const sources: NonNullable<OtherData["sources"]> = {
    ar: "json",
    stock: "json",
    ageing: "json",
    fleet: "json",
    ttd: "json",
  };

  // Build parent-code and company lookup from bundled stock JSON so DB rows retain parent-child promotion linking.
  const parentByCode = new Map<string, { par: string; pdesc: string; co: string; typ: string; brand: string; desc: string }>();
  for (const r of base.stock) {
    if (!parentByCode.has(r[0])) {
      parentByCode.set(r[0], { par: r[5], pdesc: r[6], co: r[3], typ: r[4], brand: r[2], desc: r[1] });
    }
  }

  const dailyRates = await loadItemDailyRates();

  // 1. AR Ageing — live from public.glas_food_cust_oustanding_inv + app.customers
  let arRows: ArRow[] = base.ar;
  let arDate = base.arDate;
  let arFile = base.arFile;
  try {
    const probe = await pg.query<{ reg: string | null }>(
      `SELECT to_regclass('public.glas_food_cust_oustanding_inv')::text AS reg`,
    );
    if (probe.rows[0]?.reg) {
      const { rows } = await pg.query<{
        ac: string;
        name: string;
        grp: string;
        sv: string;
        tl: string;
        acct: string;
        stop: string;
        disp: string;
        lim: number;
        ldays: number;
        pdc: number;
        doc: string | null;
        due: string | null;
        dd: number;
        no: string;
        bal: number;
      }>(
        `SELECT
           COALESCE(NULLIF(btrim(o."ACTUAL_CUSTOMER"), ''), btrim(o."SLTR_SLMAST_ACNO"), '') AS ac,
           COALESCE(NULLIF(btrim(o."ACTUAL_CUST_NAME"), ''), btrim(o."COAD_PTY_FULL_NAME"), '') AS name,
           COALESCE(btrim(o."GROUP_NAME"), '') AS grp,
           COALESCE(NULLIF(btrim(o."SALESMAN_NAME"), ''), btrim(o."SV_NAME"), '') AS sv,
           COALESCE(btrim(o."TEAM_LEAD"), '') AS tl,
           COALESCE(NULLIF(btrim(cu.accountant), ''), btrim(o."USER_NAME"), '') AS acct,
           COALESCE(btrim(o."STOP_CREDIT"), 'Credit Allowed') AS stop,
           COALESCE(btrim(o."DISPUTE_FLAG"), '') AS disp,
           COALESCE(o."APPR_CR_LIMIT", o."CREDIT_LIMIT_AMT", 0)::float8 AS lim,
           COALESCE(o."ROUTE_CR_DAYS", 0)::float8 AS ldays,
           COALESCE(o."PDC_AMOUNT", 0)::float8 AS pdc,
           to_char(COALESCE(o."DOC_DATE", o."SLTR_PSTNG_DATE"), 'YYYY-MM-DD') AS doc,
           to_char(COALESCE(o."NEW_DUE_DATE", o."DUE_DATE"), 'YYYY-MM-DD') AS due,
           COALESCE(o."OUTSTANDING_DAYS", (current_date - COALESCE(o."NEW_DUE_DATE", o."DUE_DATE")), 0)::int AS dd,
           COALESCE(btrim(o."SLTR_OUR_DOC_NO"), '') AS no,
           COALESCE(o."BALANCE_AMOUNT", 0)::float8 AS bal
         FROM public.glas_food_cust_oustanding_inv o
         LEFT JOIN app.customers cu ON cu.code = COALESCE(NULLIF(btrim(o."ACTUAL_CUSTOMER"), ''), btrim(o."SLTR_SLMAST_ACNO"))`,
      );
      if (rows.length > 0) {
        let maxDoc = "";
        arRows = rows.map((r) => {
          const doc = r.doc ?? "";
          if (doc > maxDoc) maxDoc = doc;
          const legal = classifyLegalCase(r.grp, r.stop, r.name);
          return [
            r.ac,
            r.name,
            r.grp,
            r.sv,
            r.tl,
            cleanAccountant(r.acct),
            r.stop || "Credit Allowed",
            r.disp,
            Number(r.lim) || 0,
            Number(r.ldays) || 0,
            Number(r.pdc) || 0,
            doc,
            r.due ?? "",
            Number(r.dd) || 0,
            r.no,
            Number(r.bal) || 0,
            legal.isLegal,
            legal.party,
            legal.basis,
          ];
        });
        arDate = maxDoc || new Date().toISOString().slice(0, 10);
        arFile = "Live ERP database (public.glas_food_cust_oustanding_inv)";
        sources.ar = "database";
      }
    }
  } catch {
    // Keep bundled JSON fallback
  }

  // 2. Stock Position — live from app.stock_snapshots + app.items + 90-day daily sales
  let stockRows: StockPositionRow[] = base.stock;
  let stockDate = base.stockDate;
  let stockFile = base.stockFile;
  try {
    const { rows } = await pg.query<{
      asOf: string;
      itemCode: string;
      itemName: string | null;
      brand: string | null;
      dept: string | null;
      itemType: string | null;
      qty: number;
      alloc: number;
      val: number;
    }>(
      `SELECT
         to_char(s.as_of, 'YYYY-MM-DD') AS "asOf",
         btrim(s.item_code) AS "itemCode",
         max(i.name) AS "itemName",
         max(i.brand) AS brand,
         max(i.department) AS dept,
         max(i.item_type) AS "itemType",
         COALESCE(SUM(s.qty_current), 0)::float8 AS qty,
         COALESCE(SUM(s.qty_allocated), 0)::float8 AS alloc,
         COALESCE(SUM(s.value), 0)::float8 AS val
       FROM app.stock_snapshots s
       LEFT JOIN app.items i ON i.code = s.item_code
       WHERE s.as_of = (SELECT max(as_of) FROM app.stock_snapshots)
       GROUP BY s.as_of, btrim(s.item_code)`,
    );
    if (rows.length > 0) {
      stockDate = rows[0].asOf;
      stockFile = "Live database (app.stock_snapshots)";
      stockRows = rows.map((r) => {
        const meta = parentByCode.get(r.itemCode);
        const desc = r.itemName?.trim() || meta?.desc || r.itemCode;
        const brand = r.brand?.trim() || meta?.brand || "Other";
        const deptCode = r.dept?.trim().toUpperCase() || "";
        const co = meta?.co || DEPT_COMPANY_LABEL[deptCode] || deptCode || "Trading";
        const typ = r.itemType?.trim() || meta?.typ || "SHELF";
        const par = meta?.par || r.itemCode;
        const pdesc = meta?.pdesc || desc;
        const rate = Math.max(0, dailyRates.get(r.itemCode) ?? 0);
        return [r.itemCode, desc, brand, co, typ, par, pdesc, Number(r.qty) || 0, Number(r.alloc) || 0, Number(r.val) || 0, rate];
      });
      sources.stock = "database";
    }
  } catch {
    // Keep bundled JSON fallback
  }

  // 3. Stock Ageing — live snapshots from app.stock_expiry merged with any JSON snapshots not yet in DB
  let ageingSnapshots: StockAgeingSnapshot[] = base.ageing.map((s) => ({ ...s, source: "json" }));
  try {
    const { rows } = await pg.query<{
      asOf: string;
      report: string;
      itemCode: string | null;
      item: string;
      brand: string | null;
      packing: string | null;
      category: string | null;
      location: string | null;
      cartons: number | null;
      outers: number | null;
      pieces: number | null;
      totalCost: number | null;
      expiryDate: string | null;
      rem: number | null;
      remarks: string | null;
    }>(
      `SELECT
         to_char(as_of, 'YYYY-MM-DD') AS "asOf",
         COALESCE(report, '') AS report,
         btrim(COALESCE(item_code, '')) AS "itemCode",
         COALESCE(item, '') AS item,
         COALESCE(brand, '') AS brand,
         COALESCE(packing, '') AS packing,
         COALESCE(category, '') AS category,
         COALESCE(location, '') AS location,
         cartons::float8 AS cartons,
         outers::float8 AS outers,
         pieces::float8 AS pieces,
         total_cost::float8 AS "totalCost",
         to_char(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
         CASE WHEN expiry_date IS NOT NULL THEN (expiry_date - as_of)::int ELSE NULL END AS rem,
         COALESCE(remarks, '') AS remarks
       FROM app.stock_expiry
       ORDER BY as_of, line_no`,
    );
    if (rows.length > 0) {
      const byDate = new Map<string, StockAgeingRow[]>();
      for (const r of rows) {
        const list = byDate.get(r.asOf) ?? [];
        const ic = r.itemCode ?? "";
        const par = parentByCode.get(ic)?.par ?? ic;
        const rate = Math.max(0, dailyRates.get(ic) ?? dailyRates.get(par) ?? 0);
        const pcs = Number(r.pieces) || 0;
        const ctn = Number(r.cartons) || 0;
        const otr = Number(r.outers) || 0;
        const totalPcs = pcs > 0 ? pcs : ctn > 0 ? ctn : otr > 0 ? otr : null;
        list.push([
          r.report,
          ic,
          r.item,
          r.brand || "Other",
          r.packing ?? "",
          r.category ?? "",
          r.location ?? "",
          ctn,
          otr,
          pcs,
          totalPcs,
          r.totalCost != null ? Number(r.totalCost) : null,
          0,
          r.expiryDate,
          r.rem ?? 0,
          r.remarks ?? "",
          rate,
          par,
        ]);
        byDate.set(r.asOf, list);
      }
      const dbDates = new Set(byDate.keys());
      const merged: StockAgeingSnapshot[] = [
        ...[...byDate.entries()].map(([date, snapRows]) => ({ date, source: "database" as const, rows: snapRows })),
        ...base.ageing.filter((s) => !dbDates.has(s.date)).map((s) => ({ ...s, source: "json" as const })),
      ].sort((a, b) => a.date.localeCompare(b.date));
      ageingSnapshots = merged;
      sources.ageing = merged.some((s) => s.source === "json") ? "hybrid" : "database";
    }
  } catch {
    // Keep bundled JSON fallback
  }

  return {
    ...base,
    ageing: ageingSnapshots,
    stock: stockRows,
    stockDate,
    stockFile,
    ar: arRows,
    arDate,
    arFile,
    sources,
  };
}

/** Maps an ERP brand name to the closest budget brand line (or returns the "Other / not budgeted" label). */
function resolveBudgetBrand(erpBrand: string, budgetSet: Map<string, string>, otherLabel: string): string {
  const clean = erpBrand.trim();
  if (!clean) return otherLabel;
  const upper = clean.toUpperCase();
  const exact = budgetSet.get(upper);
  if (exact) return exact;
  if (upper.includes("KDD") && upper.includes("ICE")) return budgetSet.get("KDD IC") ?? exact ?? otherLabel;
  if (upper.startsWith("AL WALIMAH") || upper === "ALWALIMAH") return budgetSet.get("WALIMAH") ?? otherLabel;
  if (upper.startsWith("ALBADIA") && upper.includes("EGG")) return budgetSet.get("ALBADIA EGG") ?? otherLabel;
  if (upper.startsWith("ALBADIA") && upper.includes("MILK")) return budgetSet.get("ALBADIA MILK") ?? otherLabel;
  if (upper.startsWith("AL BADIA") && upper.includes("TISSUE")) return budgetSet.get("AL BADIA TISSUE") ?? otherLabel;
  if (upper.includes("LAYS")) return budgetSet.get("LAYS USA") ?? otherLabel;
  if (upper.includes("BASKIN")) return budgetSet.get("BASKIN ROBBINS") ?? otherLabel;
  return otherLabel;
}

/** Builds FinData by connecting Brand Budget, Actual Brand Sales, and Group Sales to PostgreSQL, keeping JSON for Other Income vouchers, Rebates, and COGS budget. */
export async function loadV2FinData(): Promise<FinData> {
  "use cache";
  cacheTag(BRAND_BUDGET_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("minutes");

  const base = await readBundledJson<FinData>("fin.json");
  const sources: NonNullable<FinData["sources"]> = {
    brandBudget: "json",
    act: "json",
    grpSales: "json",
    oi: "json",
    rebate: "json",
  };

  // 1. Brand Budget (2026 sales budget & manager from app.brand_plan_months; COGS budget kept from JSON)
  let brandBudget = base.brandBudget;
  let budFile = base.budFile;
  try {
    const { rows } = await pg.query<{ brand: string; manager: string; month: number; amount: number }>(
      `SELECT btrim(brand) AS brand, COALESCE(max(nullif(btrim(manager), '')), '') AS manager, month, SUM(amount)::float8 AS amount
       FROM app.brand_plan_months
       WHERE year = 2026
       GROUP BY btrim(brand), month`,
    );
    if (rows.length > 0) {
      const cogsByBrand = new Map(base.brandBudget.map((x) => [x.b.toUpperCase(), x]));
      const byBrand = new Map<string, { b: string; mgr: string; s: number[]; c: number[] }>();
      for (const r of rows) {
        const key = r.brand.toUpperCase();
        const existingJson = cogsByBrand.get(key);
        const canonicalName = existingJson?.b ?? r.brand;
        let entry = byBrand.get(key);
        if (!entry) {
          entry = {
            b: canonicalName,
            mgr: r.manager || existingJson?.mgr || "",
            s: new Array(12).fill(0),
            c: existingJson ? [...existingJson.c] : new Array(12).fill(0),
          };
          byBrand.set(key, entry);
        }
        if (r.manager && !entry.mgr) entry.mgr = r.manager;
        if (r.month >= 1 && r.month <= 12) {
          entry.s[r.month - 1] += Number(r.amount) || 0;
        }
      }
      // Keep any JSON-only budget brands that had COGS or sales not in brand_plan_months
      for (const j of base.brandBudget) {
        if (!byBrand.has(j.b.toUpperCase())) {
          byBrand.set(j.b.toUpperCase(), j);
        }
      }
      brandBudget = [...byBrand.values()];
      budFile = "Live database (app.brand_plan_months) + COGS from budget JSON";
      sources.brandBudget = "hybrid";
    }
  } catch {
    // Keep bundled JSON fallback
  }

  const budgetLookup = new Map<string, string>();
  for (const x of brandBudget) budgetLookup.set(x.b.toUpperCase(), x.b);
  for (const x of base.oib) {
    if (!budgetLookup.has(x.b.toUpperCase())) budgetLookup.set(x.b.toUpperCase(), x.b);
  }

  // 2. Actual sales & cost by year, month, brand — live from app.sales_daily_dims
  let act = base.act;
  try {
    const { rows } = await pg.query<{ yr: number; mo: number; brand: string; net: number; cost: number; ret: number }>(
      `SELECT
         extract(year FROM "DOC_DATE")::int AS yr,
         extract(month FROM "DOC_DATE")::int AS mo,
         COALESCE(btrim("BRAND"), '') AS brand,
         round(SUM("NET_AMOUNT"))::float8 AS net,
         round(SUM("NET_COST"))::float8 AS cost,
         round(SUM(CASE WHEN "DOC_TYPE" = 'CR' THEN "NET_AMOUNT" ELSE 0 END))::float8 AS ret
       FROM app.sales_daily_dims
       WHERE "DOC_DATE" >= '2024-01-01'
       GROUP BY 1, 2, 3`,
    );
    if (rows.length > 0) {
      const agg = new Map<string, [number, number, string, number, number, number]>();
      for (const r of rows) {
        const mappedBrand = resolveBudgetBrand(r.brand, budgetLookup, base.other);
        const key = `${r.yr}|${r.mo}|${mappedBrand}`;
        const cur = agg.get(key) ?? [r.yr, r.mo, mappedBrand, 0, 0, 0];
        cur[3] += Number(r.net) || 0;
        cur[4] += Number(r.cost) || 0;
        cur[5] += Number(r.ret) || 0;
        agg.set(key, cur);
      }
      act = [...agg.values()];
      sources.act = "database";
    }
  } catch {
    // Keep bundled JSON fallback
  }

  // 3. Customer group net sales & cost by year (for Rebates tab) — live from app.sales_daily_dims
  let grpSales = base.grpSales;
  try {
    const { rows } = await pg.query<{ yr: number; grp: string; net: number; cost: number }>(
      `SELECT
         extract(year FROM "DOC_DATE")::int AS yr,
         COALESCE(btrim("GROUP_NAME"), '') AS grp,
         round(SUM("NET_AMOUNT"))::float8 AS net,
         round(SUM("NET_COST"))::float8 AS cost
       FROM app.sales_daily_dims
       WHERE "DOC_DATE" >= '2024-01-01' AND "GROUP_NAME" IS NOT NULL
       GROUP BY 1, 2`,
    );
    if (rows.length > 0) {
      grpSales = rows.map((r) => [r.yr, r.grp, Number(r.net) || 0, Number(r.cost) || 0]);
      sources.grpSales = "database";
    }
  } catch {
    // Keep bundled JSON fallback
  }

  // 4. Current month live MTD summary from app.sales_daily + app.sales_returns_reasons + brandBudget
  let currentMonth: CurrentMonthSummary | undefined;
  try {
    const [salesRes, retRes] = await Promise.all([
      pg.query<{
        month: string;
        lastDate: string;
        netSales: number;
        cost: number;
        prevMonthSales: number;
        lastYearSameDaysSales: number;
        lastYearFullMonthSales: number;
      }>(
        `WITH cur AS (
           SELECT date_trunc('month', max("DOC_DATE"))::date AS m_start,
                  max("DOC_DATE")::date AS max_d
           FROM app.sales_daily
         )
         SELECT
           to_char(cur.m_start, 'YYYY-MM') AS month,
           to_char(cur.max_d, 'YYYY-MM-DD') AS "lastDate",
           round(COALESCE(SUM("NET_AMOUNT") FILTER (WHERE "DOC_DATE" >= cur.m_start), 0))::float8 AS "netSales",
           round(COALESCE(SUM("NET_COST") FILTER (WHERE "DOC_DATE" >= cur.m_start), 0))::float8 AS cost,
           round(COALESCE(SUM("NET_AMOUNT") FILTER (WHERE "DOC_DATE" >= cur.m_start - interval '1 month' AND "DOC_DATE" < cur.m_start), 0))::float8 AS "prevMonthSales",
           round(COALESCE(SUM("NET_AMOUNT") FILTER (WHERE "DOC_DATE" >= cur.m_start - interval '1 year' AND "DOC_DATE" <= cur.max_d - interval '1 year'), 0))::float8 AS "lastYearSameDaysSales",
           round(COALESCE(SUM("NET_AMOUNT") FILTER (WHERE "DOC_DATE" >= cur.m_start - interval '1 year' AND "DOC_DATE" < cur.m_start - interval '1 year' + interval '1 month'), 0))::float8 AS "lastYearFullMonthSales"
         FROM app.sales_daily, cur
         WHERE "DOC_DATE" >= cur.m_start - interval '1 year'
         GROUP BY cur.m_start, cur.max_d`,
      ),
      pg.query<{ dmgExpReturns: number }>(
        `WITH cur AS (SELECT date_trunc('month', max("DOC_DATE"))::date AS m_start FROM app.sales_daily)
         SELECT round(COALESCE(SUM("NET_AMOUNT") FILTER (WHERE upper("SALES_RET_REASON_DESC") LIKE '%DAMAGE%' OR upper("SALES_RET_REASON_DESC") LIKE '%EXPIR%'), 0))::float8 AS "dmgExpReturns"
         FROM app.sales_returns_reasons, cur
         WHERE "DOC_DATE" >= cur.m_start`,
      ),
    ]);
    const row = salesRes.rows[0];
    if (row?.month) {
      const mIdx = Number(row.month.slice(5, 7)) - 1;
      const monthBudget =
        row.month.startsWith("2026-") && mIdx >= 0 && mIdx < 12
          ? brandBudget.reduce((sum, b) => sum + (b.s[mIdx] ?? 0), 0)
          : 0;
      currentMonth = {
        month: row.month,
        lastDate: row.lastDate,
        netSales: Number(row.netSales) || 0,
        cost: Number(row.cost) || 0,
        dmgExpReturns: Number(retRes.rows[0]?.dmgExpReturns) || 0,
        budget: monthBudget,
        prevMonthSales: Number(row.prevMonthSales) || 0,
        lastYearSameDaysSales: Number(row.lastYearSameDaysSales) || 0,
        lastYearFullMonthSales: Number(row.lastYearFullMonthSales) || 0,
        source: "database",
      };
    }
  } catch {
    // Fallback handled on client using latest month in sales.json
  }

  return {
    ...base,
    br: brandBudget.map((x) => x.b),
    brandBudget,
    budFile,
    act,
    grpSales,
    currentMonth,
    sources,
  };
}

/** Loads Supplier Payables snapshots live from app.supplier_ageing, falling back to supplier-payables.json. */
export async function loadV2SupplierPayablesData(): Promise<SupplierPayablesData> {
  "use cache";
  cacheTag(SUPPLIER_AGEING_CACHE_TAG);
  cacheLife("minutes");

  try {
    const { rows } = await pg.query<SupplierPayableRow & { asOf: string }>(
      `SELECT
         to_char(as_of, 'YYYY-MM-DD') AS "asOf",
         account_no AS "accountNo",
         name,
         days_1_30::float8 AS "days1To30",
         days_31_60::float8 AS "days31To60",
         days_61_90::float8 AS "days61To90",
         days_91_120::float8 AS "days91To120",
         days_121_180::float8 AS "days121To180",
         days_181_360::float8 AS "days181To360",
         over_one_year::float8 AS "overOneYear",
         total::float8 AS total
       FROM app.supplier_ageing
       ORDER BY as_of DESC, total ASC`,
    );
    if (rows.length > 0) {
      const byDate = new Map<string, SupplierPayableRow[]>();
      for (const r of rows) {
        const list = byDate.get(r.asOf) ?? [];
        list.push({
          accountNo: r.accountNo,
          name: r.name,
          days1To30: Number(r.days1To30) || 0,
          days31To60: Number(r.days31To60) || 0,
          days61To90: Number(r.days61To90) || 0,
          days91To120: Number(r.days91To120) || 0,
          days121To180: Number(r.days121To180) || 0,
          days181To360: Number(r.days181To360) || 0,
          overOneYear: Number(r.overOneYear) || 0,
          total: Number(r.total) || 0,
        });
        byDate.set(r.asOf, list);
      }
      const snapshots: SupplierPayablesSnapshot[] = [...byDate.entries()].map(([asOf, snapRows]) => ({
        asOf,
        rows: snapRows,
      }));
      return {
        source: "database",
        asOf: snapshots[0]?.asOf ?? null,
        snapshots,
      };
    }
  } catch {
    // Fall back to bundled JSON below
  }

  try {
    const raw = await readBundledJson<{ date?: string; rows?: (string | number)[][] }>("supplier-payables.json");
    const parsedRows: SupplierPayableRow[] = (raw.rows ?? []).map((r) => ({
      accountNo: String(r[0] ?? ""),
      name: String(r[1] ?? ""),
      days1To30: Number(r[2]) || 0,
      days31To60: Number(r[3]) || 0,
      days61To90: Number(r[4]) || 0,
      days91To120: Number(r[5]) || 0,
      days121To180: Number(r[6]) || 0,
      days181To360: Number(r[7]) || 0,
      overOneYear: Number(r[8]) || 0,
      total: Number(r[9]) || 0,
    }));
    const asOf = raw.date ?? null;
    return {
      source: "json",
      asOf,
      snapshots: asOf ? [{ asOf, rows: parsedRows }] : [],
    };
  } catch {
    return { source: "json", asOf: null, snapshots: [] };
  }
}
