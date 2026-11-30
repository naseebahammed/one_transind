// Sales returns (credit notes, document type CR) for a month, by supervisor and by brand, against the invoiced sales of the same group.
// Reads app.sales_inv, the app's copy of the ERP sales, which exists only where ERP data is loaded. CR lines are negative there; they are shown as positive amounts here.
// The delivery and reservation returns (DR, RR) of the Return Details workbook are not in that copy.
import { cacheLife, cacheTag } from "next/cache";
import { hasSalesView } from "@/lib/data";
import { q } from "@/lib/db";
import { roundMoney } from "@/lib/money";
import { SALES_CACHE_TAG, SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";

export type ReturnRow = { name: string; returns: number; sales: number; ratePct: number | null };
export type Returns = { returns: number; sales: number; bySupervisor: ReturnRow[]; byBrand: ReturnRow[] };

// sales is net of returns (the Trading page's definition); the return rate stays returns over sales before returns (grossSales).
const rows = (list: { name: string; returns: number; sales: number; grossSales: number }[]): ReturnRow[] =>
  list
    .filter((r) => r.returns > 0)
    .map((r) => ({ name: r.name, returns: roundMoney(r.returns), sales: roundMoney(r.sales), ratePct: r.grossSales > 0 ? roundMoney((r.returns / r.grossSales) * 100) : null }))
    .sort((a, b) => b.returns - a.returns);

export async function getReturns(periodIso: string): Promise<Returns> {
  "use cache";
  cacheTag(SALES_CACHE_TAG, SALES_ERP_CACHE_TAG);
  cacheLife("days");
  // Single pass over the compact app.sales_salesman_daily rollup (or app.sales_inv fallback) for the month, grouping by supervisor and by brand via GROUPING SETS.
  // The salesman master is keyed by code but the ERP copy has only the name, so one master row is picked per name (an active one first), as the target tracking does.
  const source = (await hasSalesView("app.sales_salesman_daily")) ? "app.sales_salesman_daily" : "app.sales_inv";
  const combined = await q<{ kind: "supervisor" | "brand"; name: string; returns: number; sales: number; grossSales: number }>(
    `WITH sm AS (
       SELECT DISTINCT ON (upper(trim(name))) upper(trim(name)) AS name_key, team_lead
       FROM app.salesmen
       ORDER BY upper(trim(name)), (upper(status) = 'ACTIVE') DESC, code
     ),
     lines AS (
       SELECT
         COALESCE(NULLIF(btrim(sm.team_lead), ''), 'Unassigned') AS supervisor,
         COALESCE(NULLIF(btrim(l."BRAND"), ''), 'No brand') AS brand,
         l."DOC_TYPE" AS doc_type,
         l."NET_AMOUNT" AS net_amount
       FROM ${source} l
       LEFT JOIN sm ON sm.name_key = upper(trim(l."SMAN_NAME"))
       WHERE l."DOC_DATE" >= $1::date AND l."DOC_DATE" < ($1::date + interval '1 month')
     )
     SELECT
       CASE WHEN GROUPING(supervisor) = 0 THEN 'supervisor' ELSE 'brand' END AS kind,
       CASE WHEN GROUPING(supervisor) = 0 THEN supervisor ELSE brand END AS name,
       -COALESCE(SUM(net_amount) FILTER (WHERE doc_type = 'CR'), 0)::float8 AS returns,
       COALESCE(SUM(net_amount), 0)::float8 AS sales,
       COALESCE(SUM(net_amount) FILTER (WHERE doc_type <> 'CR'), 0)::float8 AS "grossSales"
     FROM lines
     GROUP BY GROUPING SETS ((supervisor), (brand))`,
    [periodIso],
  );
  const supervisors = combined.filter((r) => r.kind === "supervisor");
  const brands = combined.filter((r) => r.kind === "brand");
  return {
    returns: roundMoney(supervisors.reduce((n, r) => n + r.returns, 0)),
    sales: roundMoney(supervisors.reduce((n, r) => n + r.sales, 0)),
    bySupervisor: rows(supervisors).slice(0, 10),
    byBrand: rows(brands).slice(0, 10),
  };
}
