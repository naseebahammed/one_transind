import { cacheLife, cacheTag } from "next/cache";
import { Pool } from "pg";
import { SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";
import type { PriceDifferenceLine } from "./price-differences";

if (typeof window !== "undefined") {
  throw new Error("po-database.ts is server-only and must never run in the browser.");
}

// The price-difference rows live in the PO automation app's own PostgreSQL database (tables purchase_orders, line_items, line_item_issues), not in the One Transind database.
// It is opened read-only, with its own settings in .env.local: PO_DB_HOST, PO_DB_PORT, PO_DB_NAME, PO_DB_USER, PO_DB_PASSWORD, PO_DB_SSL.
type PoEnv = Record<string, string | undefined>;

export function poDatabaseConfig(env: PoEnv = process.env) {
  if (!env.PO_DB_HOST || !env.PO_DB_NAME || !env.PO_DB_USER) return null;
  return {
    host: env.PO_DB_HOST,
    port: Number(env.PO_DB_PORT || 5432),
    database: env.PO_DB_NAME,
    user: env.PO_DB_USER,
    password: env.PO_DB_PASSWORD,
    ssl: env.PO_DB_SSL === "true" ? { rejectUnauthorized: false } : false,
  };
}

const g = globalThis as unknown as { _poPg?: Pool };

function poPool(): Pool | null {
  const config = poDatabaseConfig();
  if (!config) return null;
  if (!g._poPg) {
    const pool = new Pool({
      ...config,
      max: 3,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 30_000,
      keepAlive: true,
      options: "-c default_transaction_read_only=on", // a second guard: this app never writes to the PO database
    });
    pool.on("error", (error) => console.error("[po-pg] idle connection error:", error.message));
    g._poPg = pool;
  }
  return g._poPg;
}

export const SINCE_DAYS = 60;

/** Lines reported with a price reason in the last SINCE_DAYS days, with the customer, LPO number and both prices. Null when the PO database is not configured. */
export async function loadPriceDifferenceLines(): Promise<PriceDifferenceLine[] | null> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("minutes");
  const pool = poPool();
  if (!pool) return null;
  const { rows } = await pool.query<PriceDifferenceLine>(
    `SELECT i.id::text AS "issueId",
            i.status AS "status",
            to_char(i.reported_at AT TIME ZONE 'Asia/Qatar', 'YYYY-MM-DD"T"HH24:MI:SS') AS "reportedAt",
            i.sales_order_number AS "salesOrderNumber",
            COALESCE(NULLIF(l.our_item_code, ''), NULLIF(i.item_code, ''), NULLIF(l.article_code, ''), '') AS "productCode",
            COALESCE(NULLIF(l.our_item_description, ''), NULLIF(i.item_description, ''), l.description, '') AS "productName",
            COALESCE(p.customer, '') AS "customerName",
            COALESCE(p.customer_code, l.customer_code, '') AS "customerCode",
            COALESCE(p.po_number, l.po_number, '') AS "lpoNumber",
            COALESCE(l.qty_units, i.qty, 0)::float8 AS "quantity",
            l.unit_price::float8 AS "customerPrice",
            l.our_price::float8 AS "ourPrice"
       FROM line_item_issues i
       JOIN purchase_orders p ON p.id = i.po_id
       LEFT JOIN line_items l ON l.po_id = i.po_id AND l.order_index = i.order_index
      WHERE i.reason ILIKE 'price%' AND i.reported_at >= now() - make_interval(days => $1)
      ORDER BY i.reported_at DESC
      LIMIT 5000`,
    [SINCE_DAYS],
  );
  return rows;
}
