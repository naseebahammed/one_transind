// Invoices (RV) the ERP has not yet converted to a delivery order, so the goods are sold but not delivered. Read straight from the ERP view, which only exists on the live server.
// RV_BAL_AMT_WOT is per line and adds up to the invoice amount, so summing it does not double count.
import { cacheLife, cacheTag } from "next/cache";
import { q } from "@/lib/db";
import { roundMoney } from "@/lib/money";
import { SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";

export type PendingGroup = { name: string; value: number; invoices: number; oldestDays: number };
export type PendingDelivery = { value: number; invoices: number; oldestDays: number; bySalesman: PendingGroup[]; byDriver: PendingGroup[] };

export async function getPendingDelivery(): Promise<PendingDelivery> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("minutes");
  // Single pass over the live ERP view for grand totals, top salesmen, and top drivers.
  const rows = await q<PendingGroup & { kind: "total" | "salesman" | "driver" }>(
    `WITH src AS (
       SELECT
         COALESCE(NULLIF(btrim("Salesman"), ''), 'Unassigned') AS salesman,
         COALESCE(NULLIF(btrim("Driver"), ''), 'Unassigned') AS driver,
         "RV_BAL_AMT_WOT" AS amount,
         "Inv No" AS inv_no,
         "Inv Date" AS inv_date
       FROM public.invs_rv_not_conv_do_v
     )
     SELECT
       CASE
         WHEN GROUPING(salesman) = 1 AND GROUPING(driver) = 1 THEN 'total'
         WHEN GROUPING(salesman) = 0 THEN 'salesman'
         ELSE 'driver'
       END AS kind,
       CASE
         WHEN GROUPING(salesman) = 0 THEN salesman
         WHEN GROUPING(driver) = 0 THEN driver
         ELSE ''
       END AS name,
       COALESCE(SUM(amount), 0)::float8 AS value,
       COUNT(DISTINCT inv_no)::int AS invoices,
       COALESCE(current_date - MIN(inv_date), 0)::int AS "oldestDays"
     FROM src
     GROUP BY GROUPING SETS ((), (salesman), (driver))`,
  );
  const total = rows.find((r) => r.kind === "total");
  const topGroups = (kind: "salesman" | "driver"): PendingGroup[] =>
    rows
      .filter((r) => r.kind === kind && r.value !== 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
      .map(({ name, value, invoices, oldestDays }) => ({ name, value: roundMoney(value), invoices, oldestDays }));
  return {
    value: roundMoney(total?.value ?? 0),
    invoices: total?.invoices ?? 0,
    oldestDays: total?.oldestDays ?? 0,
    bySalesman: topGroups("salesman"),
    byDriver: topGroups("driver"),
  };
}
