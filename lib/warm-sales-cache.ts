import { listCompanies } from "@/lib/companies";
import {
  getBreakdown,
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
import { getFinalizedDoSales } from "@/lib/doc-type-report";
import { monthRange } from "@/lib/doc-type-report-helpers";
import { listEmployees } from "@/lib/employee-records";
import { listSubsidiaryMonthlyBudgetRevenue, listSubsidiaryMonthlyRevenue } from "@/lib/group-revenue";
import { getManagerTracking } from "@/lib/manager-tracking";
import { getLogisticsOverview } from "@/lib/manual-report-records";
import { getMarketReturns } from "@/lib/market-returns";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { getGroupErpReceivables, getOutstandingByCustomer } from "@/lib/receivables";
import { loadReports } from "@/lib/reports";
import { getReturns } from "@/lib/returns";
import { getComputedSalesIndicators, listEffectiveDepartmentTargets } from "@/lib/sales-indicators";
import { getSalesSectors } from "@/lib/sales-sectors";
import { listSalesDepartmentTargets, listSalesSectorIndicators } from "@/lib/sales-targets";
import { listSectors } from "@/lib/sectors";
import {
  loadV2ArAgeingPayload,
  loadV2FinPayload,
  loadV2FleetOperationsPayload,
  loadV2SalesCorePayload,
  loadV2SalesCustomersPayload,
  loadV2SalesItemsPayload,
  loadV2SalesReturnsPayload,
  loadV2SalesSalesmenPayload,
  loadV2StockOperationsPayload,
  loadV2SupplierPayablesPayload,
} from "@/lib/v2-trading-data";

export type WarmCacheResult = {
  ok: number;
  failed: number;
  durationMs: number;
};

// Keep background warm-up well below the 20-connection pg pool limit so live requests never queue behind it.
const WARM_CONCURRENCY = 5;

async function runBounded(tasks: (() => Promise<unknown>)[]): Promise<{ ok: number; failed: number }> {
  let nextIndex = 0;
  let ok = 0;
  let failed = 0;
  const workerCount = Math.min(WARM_CONCURRENCY, tasks.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < tasks.length) {
        const task = tasks[nextIndex++];
        try {
          await task();
          ok += 1;
        } catch {
          failed += 1;
        }
      }
    }),
  );
  return { ok, failed };
}

/**
 * Pre-populates the core cached sales and report queries — including the `withDo = true`
 * and current-calendar-month variants — so executive pages (/dashboard, /sales, /trading,
 * /finance, /customers, /logistics) hit warm caches on first open.
 */
export async function warmSalesCache(): Promise<WarmCacheResult> {
  const started = Date.now();
  const now = currentCalendarPeriod();
  const [overviewRes, overviewDoRes] = await Promise.allSettled([getOverview(), getOverview(true)]);
  const overview = overviewRes.status === "fulfilled" ? overviewRes.value : { year: now.year, month: now.month };
  let initialOk = (overviewRes.status === "fulfilled" ? 1 : 0) + (overviewDoRes.status === "fulfilled" ? 1 : 0);
  let initialFailed = 2 - initialOk;

  const periodIso = `${now.year}-${String(now.month + 1).padStart(2, "0")}-01`;
  const nowRange = monthRange(now.year, now.month);
  const samePeriod = overview.year === now.year && overview.month === now.month;

  const tasks: (() => Promise<unknown>)[] = [
    // Shared registry & subsidiary reports (/dashboard, /sales, /finance, /hr, /logistics)
    () => listSectors(),
    () => listCompanies(),
    () => loadReports(),
    () => listEmployees(),
    () => getLogisticsOverview(),
    () => listSubsidiaryMonthlyRevenue([now.year - 2, now.year - 1, now.year]),
    () => listSubsidiaryMonthlyBudgetRevenue(now.year),
    () => listEffectiveDepartmentTargets(now.year),
    ...(overview.year !== now.year
      ? [
          () => listSubsidiaryMonthlyRevenue([overview.year - 2, overview.year - 1, overview.year]),
          () => listSubsidiaryMonthlyBudgetRevenue(overview.year),
          () => listEffectiveDepartmentTargets(overview.year),
        ]
      : []),

    // Posted + finalized DO queries (/sales and /trading default views)
    () => getMonthly([], true),
    () => getSalesSectors(), // the /sales page calls it with no argument
    () => getSalesSectors(false), // lib/sales-indicators.ts passes false explicitly
    () => getSalesSectors(true),
    () => getDrill(now.month, "p", [], [], now.year, true),
    () => getDrill(now.month, "c", [], [], now.year, true),
    () => getStats(now.month, "group", now.year, true),
    () => getStats(now.month, "brand", now.year, true),
    () => getBreakdown(now.month, "dept", now.year, true),
    () => getSalesReturns(now.month, [], now.year, true),
    () => getFinalizedDoSales(nowRange),
    () => getMarketReturns(nowRange),
    () => listSalesDepartmentTargets(now.year),
    () => getManagerTracking(periodIso),
    () => getReturns(periodIso),
    () => listSalesSectorIndicators(periodIso),
    () => getComputedSalesIndicators(now.month, ""),

    // Posted-only & receivables queries (/dashboard, /customers, /logistics, /finance, Ask AI)
    () => getMonthly(),
    () => getSectors(),
    () => getCustomers(),
    () => getCustomers(now.year, now.month),
    () => getDrill(overview.month, "p", []),
    () => getRoutes(overview.month),
    () => getOverviewBrands(),
    () => getGroupErpReceivables(25), // same argument the dashboard passes, so the cache key matches
    () => getOutstandingByCustomer(50, undefined), // same as the customers page with no group chosen
    ...(!samePeriod
      ? [
          () => getDrill(overview.month, "p", [], [], overview.year, true),
        ]
      : []),

    // v2 Trading & Distribution pre-serialized slices (/v2/trading-distribution)
    () =>
      loadV2SalesCorePayload().then(() =>
        Promise.all([
          loadV2SalesItemsPayload(),
          loadV2SalesCustomersPayload(),
          loadV2SalesSalesmenPayload(),
          loadV2SalesReturnsPayload(),
        ]),
      ),
    () => loadV2FinPayload(),
    () => loadV2StockOperationsPayload(),
    () => loadV2FleetOperationsPayload(),
    () => loadV2ArAgeingPayload(),
    () => loadV2SupplierPayablesPayload(),
  ];

  const { ok, failed } = await runBounded(tasks);
  initialOk += ok;
  initialFailed += failed;
  return { ok: initialOk, failed: initialFailed, durationMs: Date.now() - started };
}
