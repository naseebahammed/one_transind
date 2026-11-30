// Market returns on the Trading page: credit notes (CR) whose return reason is damage or expiry, as marked by the owner. Reads app.sales_returns_reasons (migration 065).
import { cacheLife, cacheTag } from "next/cache";
import { hasSalesView } from "@/lib/data";
import { q } from "@/lib/db";
import type { DateRange } from "@/lib/doc-type-report-helpers";
import { MARKET_RETURN_REASONS } from "@/lib/market-return-reasons";
import { SALES_CACHE_TAG } from "@/lib/sales-targets";

/** Value (positive QAR) of the market damage / expiry credit notes in the range, or null where the view does not exist yet. */
export async function getMarketReturns(range: DateRange): Promise<number | null> {
  "use cache";
  cacheTag(SALES_CACHE_TAG);
  cacheLife("days");
  if (!(await hasSalesView("app.sales_returns_reasons"))) return null;
  const [row] = await q<{ value: number }>(
    `SELECT COALESCE(-SUM("NET_AMOUNT"), 0)::float8 AS value FROM app.sales_returns_reasons
     WHERE "SALES_RET_REASON_DESC" = ANY($1) AND "DOC_DATE" >= $2::date AND "DOC_DATE" < ($3::date + 1)`,
    [[...MARKET_RETURN_REASONS], range.from, range.to],
  );
  return row?.value ?? 0;
}
