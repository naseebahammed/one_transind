import { cacheLife, cacheTag } from "next/cache";
import { Pool } from "pg";
import type { CurrentStockData, StockLine } from "@/lib/current-stock";
import { SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";

if (typeof window !== "undefined") {
  throw new Error("oracle-stock.ts is server-only and must never run in the browser.");
}

// public.item_stock_alloc lives in the separate `oracle_db` PostgreSQL database (a copy of the Oracle ERP stock), not in the One Transind database.
// It is opened read-only, with its own settings in .env.local: ORACLE_DB_HOST, ORACLE_DB_PORT, ORACLE_DB_NAME, ORACLE_DB_USER, ORACLE_DB_PASSWORD, ORACLE_DB_SSL.
type OracleEnv = Record<string, string | undefined>;

export function oracleDatabaseConfig(env: OracleEnv = process.env) {
  if (!env.ORACLE_DB_HOST || !env.ORACLE_DB_NAME || !env.ORACLE_DB_USER) return null;
  return {
    host: env.ORACLE_DB_HOST,
    port: Number(env.ORACLE_DB_PORT || 5432),
    database: env.ORACLE_DB_NAME,
    user: env.ORACLE_DB_USER,
    password: env.ORACLE_DB_PASSWORD,
    ssl: env.ORACLE_DB_SSL === "true" ? { rejectUnauthorized: false } : false,
  };
}

const g = globalThis as unknown as { _oraclePg?: Pool };

function oraclePool(): Pool | null {
  const config = oracleDatabaseConfig();
  if (!config) return null;
  if (!g._oraclePg) {
    const pool = new Pool({
      ...config,
      max: 3,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 30_000,
      keepAlive: true,
      options: "-c default_transaction_read_only=on", // a second guard: this app never writes to the ERP copy
    });
    pool.on("error", (error) => console.error("[oracle-pg] idle connection error:", error.message));
    g._oraclePg = pool;
  }
  return g._oraclePg;
}

/** Every item/location row of item_stock_alloc. Null when the oracle_db settings are missing. */
export async function loadCurrentStock(): Promise<CurrentStockData | null> {
  "use cache";
  cacheTag(SALES_ERP_CACHE_TAG);
  cacheLife("minutes");
  const pool = oraclePool();
  if (!pool) return null;
  const { rows } = await pool.query<StockLine>(
    `SELECT COALESCE(brand, '') AS "brand",
            COALESCE(parent_item_code, '') AS "parentItemCode",
            COALESCE(parent_item_desc, '') AS "parentItemDescription",
            COALESCE(item_code, '') AS "itemCode",
            COALESCE(item_desc, '') AS "itemDescription",
            COALESCE(type_of_item, '') AS "itemType",
            COALESCE(location_code, '') AS "locationCode",
            COALESCE(location_name, '') AS "locationName",
            COALESCE(dept_code, '') AS "departmentCode",
            COALESCE(balance_qty, 0)::float8 AS "balanceQuantity"
       FROM public.item_stock_alloc`,
  );
  return { loadedAt: new Date().toISOString(), lines: rows };
}
