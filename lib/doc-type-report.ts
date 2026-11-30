// Sales value and cost per ERP document type (CR, DO, DR, IN-DTS) for a date range.
// Reads app.sales_doc_types (migrations 048, 049): every status, the doubled pre-2026 lines already halved. Separate from app.sales_inv, so no other page changes.
import { cacheLife, cacheTag } from "next/cache";
import { q } from "@/lib/db";
import { DOC_TYPES, fillDocTypes, type DateRange, type DocTypeRow } from "@/lib/doc-type-report-helpers";
import { SALES_CACHE_TAG, SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";

/** Every status (Finalized and Converted) unless finalizedOnly. The ERP writes "Finalized", so the check ignores case. */
export async function getDocTypeTotals(range: DateRange, finalizedOnly: boolean): Promise<DocTypeRow[]> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const rows = await q<DocTypeRow>(
    `SELECT "DOC_TYPE" AS "docType", COALESCE(SUM("NET_AMOUNT"), 0)::float8 AS value, COALESCE(SUM("NET_COST"), 0)::float8 AS cost
     FROM app.sales_doc_types
     WHERE "DOC_TYPE" = ANY($1) AND "DOC_DATE" >= $2::date AND "DOC_DATE" < ($3::date + 1)
       AND (NOT $4::boolean OR upper("TRANS_STATUS") = 'FINALIZED')
     GROUP BY "DOC_TYPE"`,
    [[...DOC_TYPES], range.from, range.to, finalizedOnly],
  );
  return fillDocTypes(rows);
}

/** Delivery orders (DO) that are finalized but not yet delivered and posted, for a date range. Posted sales (IN-OT, IN-DTS, CR) are not included, so this is never negative. */
export async function getFinalizedDoSales(range: DateRange): Promise<number> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  const [row] = await q<{ value: number }>(
    `SELECT COALESCE(SUM("NET_AMOUNT"), 0)::float8 AS value FROM app.sales_doc_types
     WHERE "DOC_TYPE" = 'DO' AND upper("TRANS_STATUS") = 'FINALIZED' AND "DOC_DATE" >= $1::date AND "DOC_DATE" < ($2::date + 1)`,
    [range.from, range.to],
  );
  return row?.value ?? 0;
}

export type DepartmentRow = { code: string; name: string; value: number; cost: number };

/** Same totals as getDocTypeTotals, split by department (label from app.sales_departments, else the code), largest first. */
export async function getDepartmentTotals(range: DateRange, finalizedOnly: boolean): Promise<DepartmentRow[]> {
  "use cache";
  cacheTag(SALES_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("days");
  return q<DepartmentRow>(
    `SELECT COALESCE(v."DEPT_CODE", '-') AS code, COALESCE(NULLIF(btrim(d.label), ''), v."DEPT_CODE", 'No department') AS name,
            SUM(v."NET_AMOUNT")::float8 AS value, SUM(v."NET_COST")::float8 AS cost
     FROM app.sales_doc_types v
     LEFT JOIN app.sales_departments d ON d.code = v."DEPT_CODE"
     WHERE v."DOC_TYPE" = ANY($1) AND v."DOC_DATE" >= $2::date AND v."DOC_DATE" < ($3::date + 1)
       AND (NOT $4::boolean OR upper(v."TRANS_STATUS") = 'FINALIZED')
     GROUP BY 1, 2
     ORDER BY value DESC`,
    [[...DOC_TYPES], range.from, range.to, finalizedOnly],
  );
}
