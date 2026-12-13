import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife, cacheTag } from "next/cache";
import { pg } from "@/lib/pg";
import { BRAND_BUDGET_CACHE_TAG } from "@/lib/brand-budget-records";
import { SUPPLIER_AGEING_CACHE_TAG } from "@/lib/supplier-ageing-records";
import { REPORTS_CACHE_TAG } from "@/lib/reports";
import { SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";
import {
  extractSalesCore,
  extractSalesCustomers,
  extractSalesItems,
  extractSalesReturns,
  extractSalesSalesmen,
  type ArAgeingData,
  type FleetOperationsData,
  type StockOperationsData,
} from "@/lib/v2-trading-slices";
import type {
  ArRow,
  CurrentMonthSummary,
  FinData,
  FleetExpenseSummary,
  OtherData,
  SalesData,
  StockAgeingRow,
  StockAgeingSnapshot,
  StockPositionRow,
  SupplierPayableRow,
  SupplierPayablesData,
  SupplierPayablesSnapshot,
} from "@/app/v2/trading-distribution/_lib/types";

export interface SerializedJsonPayload {
  body: string;
  etag: string;
}

export function serializeJsonPayload(data: unknown): SerializedJsonPayload {
  const body = JSON.stringify(data);
  const etag = `"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"`;
  return { body, etag };
}

const BUNDLED_DIR = join(process.cwd(), "data", "v2", "data");

async function readBundledJson<T>(file: string): Promise<T> {
  const raw = await readFile(join(BUNDLED_DIR, file), "utf8");
  return JSON.parse(raw) as T;
}

type BundledOtherCache = {
  base: OtherData;
  parentByCode: Map<string, { par: string; pdesc: string; co: string; typ: string; brand: string; desc: string }>;
};

let bundledOtherPromise: Promise<BundledOtherCache> | null = null;

/** Reads and indexes the static bundled other.json once per server process (callers treat it as read-only). */
function readBundledOther(): Promise<BundledOtherCache> {
  if (!bundledOtherPromise) {
    bundledOtherPromise = readBundledJson<OtherData>("other.json")
      .then((base) => {
        const parentByCode = new Map<
          string,
          { par: string; pdesc: string; co: string; typ: string; brand: string; desc: string }
        >();
        for (const r of base.stock) {
          if (!parentByCode.has(r[0])) {
            parentByCode.set(r[0], { par: r[5], pdesc: r[6], co: r[3], typ: r[4], brand: r[2], desc: r[1] });
          }
        }
        return { base, parentByCode };
      })
      .catch((error) => {
        bundledOtherPromise = null;
        throw error;
      });
  }
  return bundledOtherPromise;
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

/** Loads AR Ageing live from public.glas_food_cust_oustanding_inv + app.customers, falling back to bundled other.json. */
export async function loadV2ArAgeingData(): Promise<ArAgeingData> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("hours");

  const [{ base }, arQuery] = await Promise.all([
    readBundledOther(),
    (async () => {
      const probe = await pg.query<{ reg: string | null }>(
        `SELECT to_regclass('public.glas_food_cust_oustanding_inv')::text AS reg`,
      );
      if (!probe.rows[0]?.reg) return null;
      return pg.query<{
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
    })().catch(() => null),
  ]);

  let arRows: ArRow[] = base.ar;
  let arDate = base.arDate;
  let arFile = base.arFile;
  let source: "database" | "json" = "json";

  if (arQuery && arQuery.rows.length > 0) {
    let maxDoc = "";
    arRows = arQuery.rows.map((r) => {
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
    source = "database";
  }

  return { ar: arRows, arDate, arFile, sources: { ar: source } };
}

/** Loads Stock Position and Stock Ageing in parallel from PostgreSQL, falling back to bundled other.json. */
export async function loadV2StockOperationsData(): Promise<StockOperationsData> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("hours");

  const [{ base, parentByCode }, dailyRates, stockResult, expiryResult] = await Promise.all([
    readBundledOther(),
    loadItemDailyRates(),
    pg
      .query<{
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
      )
      .catch(() => null),
    pg
      .query<{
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
      )
      .catch(() => null),
  ]);

  let stockRows: StockPositionRow[] = base.stock;
  let stockDate = base.stockDate;
  let stockFile = base.stockFile;
  let stockSource: "database" | "json" = "json";

  if (stockResult && stockResult.rows.length > 0) {
    stockDate = stockResult.rows[0].asOf;
    stockFile = "Live database (app.stock_snapshots)";
    stockRows = stockResult.rows.map((r) => {
      const meta = parentByCode.get(r.itemCode);
      const desc = r.itemName?.trim() || meta?.desc || r.itemCode;
      const brand = r.brand?.trim() || meta?.brand || "Other";
      const deptCode = r.dept?.trim().toUpperCase() || "";
      const co = meta?.co || DEPT_COMPANY_LABEL[deptCode] || deptCode || "Trading";
      const typ = r.itemType?.trim() || meta?.typ || "SHELF";
      const par = meta?.par || r.itemCode;
      const pdesc = meta?.pdesc || desc;
      const rate = Math.max(0, dailyRates.get(r.itemCode) ?? 0);
      return [
        r.itemCode,
        desc,
        brand,
        co,
        typ,
        par,
        pdesc,
        Number(r.qty) || 0,
        Number(r.alloc) || 0,
        Number(r.val) || 0,
        rate,
      ];
    });
    stockSource = "database";
  }

  let ageingSnapshots: StockAgeingSnapshot[] = base.ageing.map((s) => ({ ...s, source: "json" }));
  let ageingSource: "database" | "hybrid" | "json" = "json";

  if (expiryResult && expiryResult.rows.length > 0) {
    const byDate = new Map<string, StockAgeingRow[]>();
    for (const r of expiryResult.rows) {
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
    ageingSource = merged.some((s) => s.source === "json") ? "hybrid" : "database";
  }

  return {
    ageing: ageingSnapshots,
    stock: stockRows,
    stockDate,
    stockFile,
    stockCover: base.stockCover,
    sources: { stock: stockSource, ageing: ageingSource },
  };
}

/** Loads Fleet Overview and TTD Truck metadata merged with YTD fleet expenses from PostgreSQL. */
export async function loadV2FleetOperationsData(): Promise<FleetOperationsData> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG);
  cacheLife("hours");

  const [{ base }, expensesResult] = await Promise.all([
    readBundledOther(),
    pg
      .query<{
        year: number;
        plateNo: string;
        fuel: number;
        maintenance: number;
        amc: number;
        insurance: number;
        legal: number;
        total: number;
      }>(
        `WITH yr AS (SELECT max(year) AS y FROM app.fleet_expenses)
         SELECT
           yr.y::int AS year,
           btrim(f.plate_no) AS "plateNo",
           round(COALESCE(SUM(f.fuel), 0))::float8 AS fuel,
           round(COALESCE(SUM(f.maintenance), 0))::float8 AS maintenance,
           round(COALESCE(SUM(f.amc), 0))::float8 AS amc,
           round(COALESCE(SUM(f.insurance), 0))::float8 AS insurance,
           round(COALESCE(SUM(f.vehicle_legal), 0))::float8 AS legal,
           round(COALESCE(SUM(f.fuel + f.maintenance + f.amc + f.insurance + f.vehicle_legal), 0))::float8 AS total
         FROM app.fleet_expenses f, yr
         WHERE f.year = yr.y AND btrim(COALESCE(f.plate_no, '')) <> ''
         GROUP BY yr.y, btrim(f.plate_no)`,
      )
      .catch(() => null),
  ]);

  let fleetExpenses: Record<string, FleetExpenseSummary> | undefined;
  let fleetExpensesYear: number | undefined;
  let fleetSource: "hybrid" | "json" = "json";

  if (expensesResult && expensesResult.rows.length > 0) {
    fleetExpensesYear = expensesResult.rows[0].year;
    fleetExpenses = {};
    for (const r of expensesResult.rows) {
      fleetExpenses[r.plateNo] = {
        total: Number(r.total) || 0,
        fuel: Number(r.fuel) || 0,
        maintenance: Number(r.maintenance) || 0,
        amc: Number(r.amc) || 0,
        insurance: Number(r.insurance) || 0,
        legal: Number(r.legal) || 0,
      };
    }
    fleetSource = "hybrid";
  }

  return {
    fleet: base.fleet,
    fleetFile: base.fleetFile,
    fleetDate: base.fleetDate,
    fleetExpenses,
    fleetExpensesYear,
    ttd: base.ttd,
    ttdFile: base.ttdFile,
    sources: { fleet: fleetSource, ttd: fleetSource },
  };
}

/** Builds full OtherData in parallel from the split Stock, Fleet, and AR loaders (kept for /v2/data/other.json compatibility). */
export async function loadV2OtherData(): Promise<OtherData> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("hours");

  const [stockData, fleetData, arData] = await Promise.all([
    loadV2StockOperationsData(),
    loadV2FleetOperationsData(),
    loadV2ArAgeingData(),
  ]);

  return {
    ageing: stockData.ageing,
    stock: stockData.stock,
    stockFile: stockData.stockFile,
    stockDate: stockData.stockDate,
    stockCover: stockData.stockCover,
    ar: arData.ar,
    arFile: arData.arFile,
    arDate: arData.arDate,
    fleet: fleetData.fleet,
    fleetFile: fleetData.fleetFile,
    fleetDate: fleetData.fleetDate,
    fleetExpenses: fleetData.fleetExpenses,
    fleetExpensesYear: fleetData.fleetExpensesYear,
    ttd: fleetData.ttd,
    ttdFile: fleetData.ttdFile,
    sources: {
      ar: arData.sources?.ar ?? "json",
      stock: stockData.sources?.stock ?? "json",
      ageing: stockData.sources?.ageing ?? "json",
      fleet: fleetData.sources?.fleet ?? "json",
      ttd: fleetData.sources?.ttd ?? "json",
    },
  };
}

let inflightSalesBuild: Promise<SalesData> | null = null;

function buildV2SalesDataOnce(): Promise<SalesData> {
  if (!inflightSalesBuild) {
    inflightSalesBuild = buildV2SalesData().finally(() => {
      inflightSalesBuild = null;
    });
  }
  return inflightSalesBuild;
}

/** Loads base sales.json (from V2_SALES_DIR or bundled copy) and merges any newer rows live from app.sales_trading_lines so every sales tab is current to the latest DB date. */
export async function loadV2SalesData(): Promise<SalesData> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return buildV2SalesDataOnce();
}

async function buildV2SalesData(): Promise<SalesData> {

  let raw: string;
  if (process.env.V2_SALES_DIR) {
    try {
      raw = await readFile(join(process.env.V2_SALES_DIR, "sales.json"), "utf8");
    } catch {
      raw = await readFile(join(BUNDLED_DIR, "sales.json"), "utf8");
    }
  } else {
    raw = await readFile(join(BUNDLED_DIR, "sales.json"), "utf8");
  }
  const base = JSON.parse(raw) as SalesData;

  try {
    const { rows } = await pg.query<{
      month: string;
      day: string;
      op: string;
      ch: string;
      st: string;
      it: string;
      brand: string;
      ic: string | null;
      itemName: string | null;
      pack: string | null;
      cc: string | null;
      custName: string | null;
      custGroup: string;
      sc: string;
      smanName: string;
      rg: number;
      rd: string;
      net: number;
      retVal: number;
      cost: number;
      qty: number;
      retQty: number;
      driver: string;
      docNo: string | null;
    }>(
      `SELECT
         to_char("DOC_DATE", 'YYYY-MM') AS month,
         to_char("DOC_DATE", 'YYYY-MM-DD') AS day,
         COALESCE(NULLIF(btrim("OP_TYPE"), ''), 'NA') AS op,
         COALESCE(NULLIF(btrim("CUST_CATEGORY"), ''), 'NA') AS ch,
         COALESCE(NULLIF(btrim("SALE_TYPE_NAME"), ''), 'NA') AS st,
         COALESCE(NULLIF(btrim("TYPE_OF_ITEM"), ''), 'NA') AS it,
         COALESCE(NULLIF(btrim("BRAND"), ''), 'NA') AS brand,
         "ITEM_CODE"::text AS ic,
         "ITEM_NAME" AS "itemName",
         "PACKING" AS pack,
         "CUST_NO"::text AS cc,
         "CUST_NAME" AS "custName",
         COALESCE(NULLIF(btrim("GROUP_NAME"), ''), 'NA') AS "custGroup",
         COALESCE(NULLIF(btrim("SMAN_CODE"), ''), 'NA') AS sc,
         COALESCE(NULLIF(btrim("SMAN_NAME"), ''), 'NA') AS "smanName",
         g.return_group AS rg,
         CASE WHEN "DOC_TYPE" = 'CR' THEN COALESCE("SALES_RET_REASON_CODE", '') || ' | ' || COALESCE(NULLIF("SALES_RET_REASON_DESC", ''), 'UNSPECIFIED') ELSE '' END AS rd,
         COALESCE("NET_AMOUNT", 0)::float8 AS net,
         CASE WHEN g.return_group IN (1, 2) THEN COALESCE("NET_AMOUNT", 0) ELSE 0 END::float8 AS "retVal",
         COALESCE("NET_COST", 0)::float8 AS cost,
         COALESCE("QTY_PCS", 0)::float8 AS qty,
         CASE WHEN g.return_group IN (1, 2) THEN COALESCE("QTY_PCS", 0) ELSE 0 END::float8 AS "retQty",
         upper(regexp_replace(btrim(COALESCE("DRIVER_NAME", '')), '\\s+', ' ', 'g')) AS driver,
         "DOC_NO"::text AS "docNo"
       FROM app.sales_trading_lines,
       LATERAL (SELECT CASE
         WHEN "DOC_TYPE" <> 'CR' THEN 0
         WHEN upper(COALESCE("SALES_RET_REASON_DESC", '')) LIKE '%NEAR%' THEN 3
         WHEN upper(COALESCE("SALES_RET_REASON_DESC", '')) LIKE '%EXPIR%' THEN 2
         WHEN upper(COALESCE("SALES_RET_REASON_DESC", '')) LIKE '%DAMAGE%' THEN 1
         ELSE 3 END AS return_group) g
       WHERE "DOC_DATE" > $1::date`,
      [base.lastDate],
    );

    if (rows.length === 0) return base;

    const ensureIdx = (arr: string[], map: Map<string, number>, val: string) => {
      const existing = map.get(val);
      if (existing !== undefined) return existing;
      const idx = arr.length;
      arr.push(val);
      map.set(val, idx);
      return idx;
    };

    const monthMap = new Map(base.months.map((v, i) => [v, i]));
    const yearMap = new Map(base.years.map((v, i) => [v, i]));
    const opMap = new Map(base.dims.op.map((v, i) => [v, i]));
    const chMap = new Map(base.dims.ch.map((v, i) => [v, i]));
    const stMap = new Map(base.dims.st.map((v, i) => [v, i]));
    const itMap = new Map(base.dims.it.map((v, i) => [v, i]));
    const brandMap = new Map(base.dims.brand.map((v, i) => [v, i]));
    const itemMap = new Map(base.items.map((v, i) => [v[0], i]));
    const custMap = new Map(base.custs.map((v, i) => [v[0], i]));
    const smenMap = new Map(base.smen.map((v, i) => [v[0], i]));
    const drvMap = new Map(base.drivers.map((v, i) => [v, i]));
    const rdlMap = new Map(base.rdl.map((v, i) => [v[0], i]));

    // Index existing cube rows for months/years that might overlap (if lastDate was mid-month)
    const k1Map = new Map<string, number[]>();
    const k2Map = new Map<string, number[]>();
    const k3Map = new Map<string, number[]>();
    const k4Map = new Map<string, { row: number[]; custs: Set<string>; items: Set<string> }>();
    const k5Map = new Map<string, number[]>();
    const k5bMap = new Map<string, number[]>();
    const k6Map = new Map<string, number[]>();
    const k7Map = new Map<string, number[]>();
    const k8Map = new Map<string, number[]>();
    const k9Map = new Map<string, { row: number[]; docs: Set<string>; custs: Set<string> }>();

    // Index existing yearly cubes (k5, k5b, k7) so delta adds into the existing year row
    const k5Existing = new Map<string, number[]>();
    for (const r of base.k5) k5Existing.set(`${r[0]}|${r[1]}|${r[2]}`, r);
    const k5bExisting = new Map<string, number[]>();
    for (const r of base.k5b) k5bExisting.set(`${r[0]}|${r[1]}|${r[2]}`, r);
    const k7Existing = new Map<string, number[]>();
    for (const r of base.k7) k7Existing.set(`${r[0]}|${r[1]}|${r[2]}`, r);

    const qtyMonthSet = new Set(base.qtyMonths);
    const retMonthSet = new Set(base.retMonths);
    let maxDay = base.lastDate;

    for (const r of rows) {
      if (r.day > maxDay) maxDay = r.day;
      const mi = ensureIdx(base.months, monthMap, r.month);
      const yi = ensureIdx(base.years, yearMap, r.month.slice(0, 4));
      const opi = ensureIdx(base.dims.op, opMap, r.op);
      const chi = ensureIdx(base.dims.ch, chMap, r.ch);
      const sti = ensureIdx(base.dims.st, stMap, r.st);
      const iti = ensureIdx(base.dims.it, itMap, r.it);
      const bri = ensureIdx(base.dims.brand, brandMap, r.brand);

      if (Math.abs(r.qty) > 0) qtyMonthSet.add(mi);
      if (r.rd && !r.rd.startsWith("NA |")) retMonthSet.add(mi);

      // k1: [month, op, ch, st, it, brand, rg, net, retVal, cost, qty, retQty]
      const k1k = `${mi}|${opi}|${chi}|${sti}|${iti}|${bri}|${r.rg}`;
      let r1 = k1Map.get(k1k);
      if (!r1) {
        r1 = [mi, opi, chi, sti, iti, bri, r.rg, 0, 0, 0, 0, 0];
        k1Map.set(k1k, r1);
      }
      r1[7] += r.net;
      r1[8] += r.retVal;
      r1[9] += r.cost;
      r1[10] += r.qty;
      r1[11] += r.retQty;

      let ici: number | undefined;
      if (r.ic != null) {
        ici = itemMap.get(r.ic);
        if (ici === undefined) {
          ici = base.items.length;
          base.items.push([r.ic, r.itemName ?? "", bri, iti, r.pack ?? ""]);
          itemMap.set(r.ic, ici);
        }
        const k2k = `${ici}|${mi}|${opi}`;
        let r2 = k2Map.get(k2k);
        if (!r2) {
          r2 = [ici, mi, opi, 0, 0, 0, 0, 0];
          k2Map.set(k2k, r2);
        }
        r2[3] += r.net;
        r2[4] += r.retVal;
        r2[5] += r.cost;
        r2[6] += r.qty;
        r2[7] += r.retQty;
      }

      let cci: number | undefined;
      if (r.cc != null) {
        cci = custMap.get(r.cc);
        if (cci === undefined) {
          cci = base.custs.length;
          base.custs.push([r.cc, r.custName ?? "", r.custGroup, chi]);
          custMap.set(r.cc, cci);
        }
        const k3k = `${cci}|${mi}|${opi}`;
        let r3 = k3Map.get(k3k);
        if (!r3) {
          r3 = [cci, mi, opi, 0, 0, 0, 0, 0];
          k3Map.set(k3k, r3);
        }
        r3[3] += r.net;
        r3[4] += r.retVal;
        r3[5] += r.cost;
        r3[6] += r.qty;
        r3[7] += r.retQty;
      }

      if (r.sc !== "NA") {
        let sci = smenMap.get(r.sc);
        if (sci === undefined) {
          sci = base.smen.length;
          base.smen.push([r.sc, r.smanName]);
          smenMap.set(r.sc, sci);
        }
        const k4k = `${sci}|${mi}|${opi}`;
        let e4 = k4Map.get(k4k);
        if (!e4) {
          e4 = { row: [sci, mi, opi, 0, 0, 0, 0, 0, 0, 0], custs: new Set(), items: new Set() };
          k4Map.set(k4k, e4);
        }
        e4.row[3] += r.net;
        e4.row[4] += r.retVal;
        e4.row[5] += r.cost;
        e4.row[6] += r.qty;
        e4.row[7] += r.retQty;
        if (r.net > 0) {
          if (r.cc) e4.custs.add(r.cc);
          if (r.ic) e4.items.add(r.ic);
        }

        if (cci !== undefined) {
          const k5k = `${sci}|${cci}|${yi}`;
          let r5 = k5Map.get(k5k);
          if (!r5) {
            r5 = [sci, cci, yi, 0, 0];
            k5Map.set(k5k, r5);
          }
          r5[3] += r.net;
          r5[4] += r.retVal;
        }

        const k5bk = `${sci}|${bri}|${yi}`;
        let r5b = k5bMap.get(k5bk);
        if (!r5b) {
          r5b = [sci, bri, yi, 0, 0];
          k5bMap.set(k5bk, r5b);
        }
        r5b[3] += r.net;
        r5b[4] += r.retVal;

        if (ici !== undefined) {
          const k7k = `${sci}|${ici}|${yi}`;
          let r7 = k7Map.get(k7k);
          if (!r7) {
            r7 = [sci, ici, yi, 0, 0, 0];
            k7Map.set(k7k, r7);
          }
          r7[3] += r.net;
          r7[4] += r.qty;
          r7[5] += r.retVal;
        }
      }

      if (r.retVal !== 0) {
        if (r.rd) {
          let rdi = rdlMap.get(r.rd);
          if (rdi === undefined) {
            rdi = base.rdl.length;
            base.rdl.push([r.rd, r.rg]);
            rdlMap.set(r.rd, rdi);
          }
          const k6k = `${mi}|${opi}|${chi}|${rdi}`;
          let r6 = k6Map.get(k6k);
          if (!r6) {
            r6 = [mi, opi, chi, rdi, 0, 0];
            k6Map.set(k6k, r6);
          }
          r6[4] += r.retVal;
          r6[5] += r.retQty;
        }
        if (ici !== undefined && cci !== undefined) {
          const k8k = `${ici}|${cci}|${mi}`;
          let r8 = k8Map.get(k8k);
          if (!r8) {
            r8 = [ici, cci, mi, 0, 0];
            k8Map.set(k8k, r8);
          }
          r8[3] += r.retVal;
          r8[4] += r.retQty;
        }
      }

      if (r.driver) {
        const di = ensureIdx(base.drivers, drvMap, r.driver);
        const k9k = `${di}|${mi}`;
        let e9 = k9Map.get(k9k);
        if (!e9) {
          e9 = { row: [di, mi, 0, 0, 0, 0], docs: new Set(), custs: new Set() };
          k9Map.set(k9k, e9);
        }
        if (r.net > 0) {
          e9.row[2] += r.net;
          if (r.docNo) e9.docs.add(r.docNo);
          if (r.cc) e9.custs.add(r.cc);
        }
        e9.row[5] += r.retVal;
      }
    }

    const roundTail = (row: number[], fromIdx: number) => {
      for (let i = fromIdx; i < row.length; i++) row[i] = Math.round(row[i]);
      return row;
    };

    for (const r of k1Map.values()) base.k1.push(roundTail(r, 7));
    for (const r of k2Map.values()) base.k2.push(roundTail(r, 3));
    for (const r of k3Map.values()) base.k3.push(roundTail(r, 3));
    for (const e of k4Map.values()) {
      e.row[8] = e.custs.size;
      e.row[9] = e.items.size;
      base.k4.push(roundTail(e.row, 3));
    }
    for (const [k, r] of k5Map) {
      const ex = k5Existing.get(k);
      if (ex) {
        ex[3] = Math.round(ex[3] + r[3]);
        ex[4] = Math.round(ex[4] + r[4]);
      } else if (Math.round(r[3]) !== 0) {
        base.k5.push(roundTail(r, 3));
      }
    }
    for (const [k, r] of k5bMap) {
      const ex = k5bExisting.get(k);
      if (ex) {
        ex[3] = Math.round(ex[3] + r[3]);
        ex[4] = Math.round(ex[4] + r[4]);
      } else if (Math.round(r[3]) !== 0) {
        base.k5b.push(roundTail(r, 3));
      }
    }
    for (const r of k6Map.values()) base.k6.push(roundTail(r, 4));
    for (const [k, r] of k7Map) {
      const ex = k7Existing.get(k);
      if (ex) {
        ex[3] = Math.round(ex[3] + r[3]);
        ex[4] = Math.round(ex[4] + r[4]);
        ex[5] = Math.round(ex[5] + r[5]);
      } else if (Math.round(r[3]) !== 0 || Math.round(r[4]) !== 0) {
        base.k7.push(roundTail(r, 3));
      }
    }
    for (const r of k8Map.values()) {
      if (Math.abs(Math.round(r[3])) >= 100) base.k8.push(roundTail(r, 3));
    }
    for (const e of k9Map.values()) {
      e.row[3] = e.docs.size;
      e.row[4] = e.custs.size;
      base.k9.push(roundTail(e.row, 2));
    }

    base.lastDate = maxDay;
    base.qtyMonths = [...qtyMonthSet].sort((a, b) => a - b);
    base.retMonths = [...retMonthSet].sort((a, b) => a - b);
    const [ly, lm, ld] = maxDay.split("-").map(Number);
    const maxMonthIdx = monthMap.get(maxDay.slice(0, 7));
    base.partial =
      maxMonthIdx !== undefined && ld < new Date(ly, lm, 0).getDate() ? [maxMonthIdx] : [];
  } catch {
    // Serve base sales.json if DB delta query fails
  }

  return base;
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

/** Builds FinData by connecting Brand Budget, Actual Brand Sales, and Group Sales to PostgreSQL in parallel, keeping JSON for Other Income vouchers, Rebates, and COGS budget. */
export async function loadV2FinData(): Promise<FinData> {
  "use cache";
  cacheTag(BRAND_BUDGET_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("hours");

  const [base, budgetRes, actRes, grpRes, salesRes, retRes, brandRes] = await Promise.all([
    readBundledJson<FinData>("fin.json"),
    pg
      .query<{ brand: string; manager: string; month: number; amount: number }>(
        `SELECT btrim(brand) AS brand, COALESCE(max(nullif(btrim(manager), '')), '') AS manager, month, SUM(amount)::float8 AS amount
         FROM app.brand_plan_months
         WHERE year = 2026
         GROUP BY btrim(brand), month`,
      )
      .catch(() => null),
    pg
      .query<{ yr: number; mo: number; brand: string; net: number; cost: number; ret: number }>(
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
      )
      .catch(() => null),
    pg
      .query<{ yr: number; grp: string; net: number; cost: number }>(
        `SELECT
           extract(year FROM "DOC_DATE")::int AS yr,
           COALESCE(btrim("GROUP_NAME"), '') AS grp,
           round(SUM("NET_AMOUNT"))::float8 AS net,
           round(SUM("NET_COST"))::float8 AS cost
         FROM app.sales_daily_dims
         WHERE "DOC_DATE" >= '2024-01-01' AND "GROUP_NAME" IS NOT NULL
         GROUP BY 1, 2`,
      )
      .catch(() => null),
    pg
      .query<{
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
      )
      .catch(() => null),
    pg
      .query<{ dmgExpReturns: number }>(
        `WITH cur AS (SELECT date_trunc('month', max("DOC_DATE"))::date AS m_start FROM app.sales_daily)
         SELECT round(COALESCE(SUM("NET_AMOUNT") FILTER (WHERE upper("SALES_RET_REASON_DESC") LIKE '%DAMAGE%' OR upper("SALES_RET_REASON_DESC") LIKE '%EXPIR%'), 0))::float8 AS "dmgExpReturns"
         FROM app.sales_returns_reasons, cur
         WHERE "DOC_DATE" >= cur.m_start`,
      )
      .catch(() => null),
    pg
      .query<{ brand: string; net: number }>(
        `WITH cur AS (SELECT date_trunc('month', max("DOC_DATE"))::date AS m_start FROM app.sales_daily)
         SELECT COALESCE(NULLIF(btrim("BRAND"), ''), 'NA') AS brand, round(SUM("NET_AMOUNT"))::float8 AS net
         FROM app.sales_daily_dims, cur
         WHERE "DOC_DATE" >= cur.m_start
         GROUP BY 1`,
      )
      .catch(() => null),
  ]);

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
  if (budgetRes && budgetRes.rows.length > 0) {
    const cogsByBrand = new Map(base.brandBudget.map((x) => [x.b.toUpperCase(), x]));
    const byBrand = new Map<string, { b: string; mgr: string; s: number[]; c: number[] }>();
    for (const r of budgetRes.rows) {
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

  const budgetLookup = new Map<string, string>();
  for (const x of brandBudget) budgetLookup.set(x.b.toUpperCase(), x.b);
  for (const x of base.oib) {
    if (!budgetLookup.has(x.b.toUpperCase())) budgetLookup.set(x.b.toUpperCase(), x.b);
  }

  // 2. Actual sales & cost by year, month, brand — live from app.sales_daily_dims
  let act = base.act;
  if (actRes && actRes.rows.length > 0) {
    const agg = new Map<string, [number, number, string, number, number, number]>();
    for (const r of actRes.rows) {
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

  // 3. Customer group net sales & cost by year (for Rebates tab) — live from app.sales_daily_dims
  let grpSales = base.grpSales;
  if (grpRes && grpRes.rows.length > 0) {
    grpSales = grpRes.rows.map((r) => [r.yr, r.grp, Number(r.net) || 0, Number(r.cost) || 0]);
    sources.grpSales = "database";
  }

  // 4. Current month live MTD summary from app.sales_daily + app.sales_returns_reasons + brandBudget
  let currentMonth: CurrentMonthSummary | undefined;
  const row = salesRes?.rows[0];
  if (row?.month && retRes && brandRes) {
    const mIdx = Number(row.month.slice(5, 7)) - 1;
    const monthBudget =
      row.month.startsWith("2026-") && mIdx >= 0 && mIdx < 12
        ? brandBudget.reduce((sum, b) => sum + (b.s[mIdx] ?? 0), 0)
        : 0;
    const byBrand: Record<string, number> = {};
    for (const b of brandRes.rows) {
      if (b.brand) byBrand[b.brand.toUpperCase()] = Number(b.net) || 0;
    }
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
      byBrand,
      source: "database",
    };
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
  cacheLife("hours");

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
      days1To30: Number(r[3]) || 0,
      days31To60: Number(r[4]) || 0,
      days61To90: Number(r[5]) || 0,
      days91To120: Number(r[6]) || 0,
      days121To180: Number(r[7]) || 0,
      days181To360: Number(r[8]) || 0,
      overOneYear: Number(r[9]) || 0,
      total: Number(r[10]) || 0,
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

// Pre-serialized JSON + ETag cache wrappers so HTTP hits read a single string instead of
// deserializing large nested object graphs and running JSON.stringify() on every request.

export async function loadV2SalesCorePayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(extractSalesCore(await loadV2SalesData()));
}

export async function loadV2SalesItemsPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(extractSalesItems(await loadV2SalesData()));
}

export async function loadV2SalesCustomersPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(extractSalesCustomers(await loadV2SalesData()));
}

export async function loadV2SalesSalesmenPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(extractSalesSalesmen(await loadV2SalesData()));
}

export async function loadV2SalesReturnsPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(extractSalesReturns(await loadV2SalesData()));
}

export async function loadV2SalesPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(await loadV2SalesData());
}

export async function loadV2StockOperationsPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(await loadV2StockOperationsData());
}

export async function loadV2FleetOperationsPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(await loadV2FleetOperationsData());
}

export async function loadV2ArAgeingPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(await loadV2ArAgeingData());
}

export async function loadV2OtherPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(REPORTS_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(await loadV2OtherData());
}

export async function loadV2FinPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(BRAND_BUDGET_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(await loadV2FinData());
}

export async function loadV2SupplierPayablesPayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(SUPPLIER_AGEING_CACHE_TAG);
  cacheLife("hours");
  return serializeJsonPayload(await loadV2SupplierPayablesData());
}
