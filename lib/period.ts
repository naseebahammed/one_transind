import { cacheLife, cacheTag } from "next/cache";
import { validateSqlTableIdentifier } from "@/lib/input-validation";
import { periodOf } from "@/lib/period-calc";
import { pg } from "@/lib/pg";
import { SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";

async function maxDate(tableIdentifier: string) {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("days");
  let safeTable = validateSqlTableIdentifier(tableIdentifier);
  if (safeTable === "app.sales_inv") {
    const { rows: [view] } = await pg.query<{ reg: string | null }>(`SELECT to_regclass('app.sales_daily')::text AS reg`);
    if (view?.reg) safeTable = "app.sales_daily";
  }
  const { rows: [mx] } = await pg.query<{ d: string | null }>(`SELECT MAX("DOC_DATE")::text AS d FROM ${safeTable}`);
  return mx.d;
}

// "This month" = the month of the latest date in the sales table, counted up to that day.
export async function getPeriod(table: string) {
  const strippedAlias = table.trim().replace(/\s+s$/, "");
  const safeTable = validateSqlTableIdentifier(strippedAlias);
  return periodOf(await maxDate(safeTable));
}
