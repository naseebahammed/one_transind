import { requireUser } from "@/lib/guard";
import {
  loadV2ArAgeingPayload,
  loadV2FinPayload,
  loadV2FleetOperationsPayload,
  loadV2OtherPayload,
  loadV2SalesCorePayload,
  loadV2SalesCustomersPayload,
  loadV2SalesItemsPayload,
  loadV2SalesPayload,
  loadV2SalesReturnsPayload,
  loadV2SalesSalesmenPayload,
  loadV2StockOperationsPayload,
  loadV2SupplierPayablesPayload,
  serializeJsonPayload,
  type SerializedJsonPayload,
} from "@/lib/v2-trading-data";
import { etagMatches } from "@/lib/v2-trading-slices";
import { loadCustomerRebatePayload, loadSalesExpensePayload } from "@/lib/v2-rebate-expense-data";
import { loadCurrentStock } from "@/lib/oracle-stock";
import { getManagerTracking } from "@/lib/manager-tracking";
import { currentCalendarPeriod } from "@/lib/period-calc";

// JSON behind the v2 dashboards, kept in data/v2/data (never in public/) and served only to signed-in users with the trading module.
// Every endpoint merges live PostgreSQL tables with bundled JSON fallbacks for datasets not yet in the database.
const PAYLOAD_LOADERS = new Map<string, () => Promise<SerializedJsonPayload>>([
  ["sales-core.json", loadV2SalesCorePayload],
  ["sales-items.json", loadV2SalesItemsPayload],
  ["sales-customers.json", loadV2SalesCustomersPayload],
  ["sales-salesmen.json", loadV2SalesSalesmenPayload],
  ["sales-returns.json", loadV2SalesReturnsPayload],
  ["sales.json", loadV2SalesPayload],
  ["stock-operations.json", loadV2StockOperationsPayload],
  ["fleet.json", loadV2FleetOperationsPayload],
  ["ar.json", loadV2ArAgeingPayload],
  ["other.json", loadV2OtherPayload],
  ["fin.json", loadV2FinPayload],
  ["supplier-payables.json", loadV2SupplierPayablesPayload],
  ["customer-rebate.json", loadCustomerRebatePayload],
  ["sales-expense.json", loadSalesExpensePayload],
]);

const BASE_CACHE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "private, max-age=300",
  Vary: "Cookie",
} as const;

function respondWithPayload(req: Request, payload: SerializedJsonPayload): Response {
  const headers = { ...BASE_CACHE_HEADERS, ETag: payload.etag };
  if (etagMatches(req.headers.get("if-none-match"), payload.etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(payload.body, {
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  await requireUser("trading");
  const { file } = await params;

  try {
    const loader = PAYLOAD_LOADERS.get(file);
    if (loader) {
      return respondWithPayload(req, await loader());
    }
    if (file === "current-stock.json") {
      const data = await loadCurrentStock();
      // 503 (not 404) so the dashboard can tell "oracle_db settings missing" from a bad link.
      if (!data) return new Response("oracle_db is not configured (ORACLE_DB_* in .env.local)", { status: 503 });
      return respondWithPayload(req, serializeJsonPayload(data));
    }
    if (file === "manager-targets.json") {
      const { year, month } = currentCalendarPeriod();
      const period = `${year}-${String(month + 1).padStart(2, "0")}-01`; // month is 0-based, as on the sales page
      const tracking = await getManagerTracking(period).catch(() => null);
      if (!tracking) return new Response("manager targets need the ERP sales copy (app.sales_inv), which only exists on the live server", { status: 503 });
      return respondWithPayload(req, serializeJsonPayload({ period, tracking }));
    }
    return new Response(null, { status: 404 });
  } catch {
    return new Response(null, { status: 404 });
  }
}
