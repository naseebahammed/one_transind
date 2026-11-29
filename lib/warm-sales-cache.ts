import {
  getCustomers,
  getDrill,
  getMonthly,
  getOverview,
  getOverviewBrands,
  getRoutes,
  getSalesReturns,
  getSectors,
  getStats,
} from "@/lib/data";
import { getGroupErpReceivables, getOutstandingByCustomer } from "@/lib/receivables";
import { loadReports } from "@/lib/reports";

export type WarmCacheResult = {
  ok: number;
  failed: number;
  durationMs: number;
};

/**
 * Pre-populates the core cached sales and report queries so executive pages
 * (/dashboard, /sales, /trading, /customers, /logistics) do not hit a cold cache.
 */
export async function warmSalesCache(): Promise<WarmCacheResult> {
  const started = Date.now();
  const overview = await getOverview();
  const tasks: Promise<unknown>[] = [
    getMonthly(),
    getSectors(),
    getCustomers(),
    getDrill(overview.month, "p", [], [], overview.year),
    getDrill(overview.month, "c", [], [], overview.year),
    getStats(overview.month, "group", overview.year),
    getStats(overview.month, "brand", overview.year),
    getRoutes(overview.month),
    getSalesReturns(overview.month, [], overview.year),
    getOverviewBrands(),
    getGroupErpReceivables(),
    getOutstandingByCustomer(),
    loadReports(),
  ];
  const results = await Promise.allSettled(tasks);
  const ok = results.filter((r) => r.status === "fulfilled").length + 1;
  const failed = results.length + 1 - ok;
  return { ok, failed, durationMs: Date.now() - started };
}
