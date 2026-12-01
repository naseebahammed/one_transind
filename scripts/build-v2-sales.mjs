// Rebuilds data/v2/data/sales.json (the v2 trading dashboard's sales) from app.sales_trading_lines. Run after scripts/refresh-sales.mjs: node --env-file=.env.local scripts/build-v2-sales.mjs
// Takes about 7 minutes on the live database (read-only; it only uses a session temp table). The old file stays in place until the new one is complete.
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { buildTradingSales } from "../lib/trading-sales-cube.ts";

// V2_SALES_DIR (set in docker-compose.yml) is a folder shared with the app container, which serves sales.json from there; without it the file goes into data/v2/data as before.
const target = join(process.env.V2_SALES_DIR ?? fileURLToPath(new URL("../data/v2/data", import.meta.url)), "sales.json");
const c = new pg.Client({ host: process.env.PGHOST, port: Number(process.env.PGPORT || 5432), database: process.env.PGDATABASE, user: process.env.PGUSER, password: process.env.PGPASSWORD, ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : false });
await c.connect();
const t0 = Date.now();
const data = await buildTradingSales(c);
await c.end();
const json = JSON.stringify(data);
const temporary = `${target}.tmp`;
writeFileSync(temporary, json);
renameSync(temporary, target);
console.log(`sales.json rebuilt in ${Math.round((Date.now() - t0) / 1000)}s: ${(json.length / 1e6).toFixed(1)} MB, data to ${data.lastDate}`);
