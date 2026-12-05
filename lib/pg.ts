import { Pool, types } from "pg";
import { roundMoney } from "@/lib/money";
import { databaseConfig } from "@/lib/server-config";

if (typeof window !== "undefined") {
  throw new Error("lib/pg.ts is server-only and must never run in the browser.");
}

// Every NUMERIC / FLOAT column comes back as a number rounded to 2 decimals (pg returns NUMERIC as text by default).
for (const oid of [types.builtins.NUMERIC, types.builtins.FLOAT8, types.builtins.FLOAT4]) {
  types.setTypeParser(oid, (text) => roundMoney(parseFloat(text)));
}

const g = globalThis as unknown as { _pg?: Pool };

const parsedPoolMax = Number(process.env.PGPOOL_MAX);
const poolMax = Number.isInteger(parsedPoolMax) && parsedPoolMax >= 5 && parsedPoolMax <= 50 ? parsedPoolMax : 20;

function createPool(): Pool {
  const pool = new Pool({
    ...databaseConfig(),
    max: poolMax, // 20 slots keep fast UI queries and /api/follow heartbeats from queueing behind heavy parallel ERP scans
    connectionTimeoutMillis: 30_000, // also covers waiting for a free pool slot, not just the TCP connect
    idleTimeoutMillis: 30_000,
    keepAlive: true, // stops firewalls on the network from silently dropping idle connections (ECONNRESET)
    statement_timeout: 90_000, // aborts runaway queries so pool connections are never pinned indefinitely; 90 s because the cached sales queries take up to ~50 s when the database is slow
  });
  // An idle connection reset by the network emits 'error' on the pool; without a listener Node crashes. The pool discards that connection and opens a new one on demand.
  pool.on("error", (error) => console.error("[pg] idle connection error:", error.message));
  return pool;
}

export const pg = (g._pg ??= createPool());
