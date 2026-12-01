// Re-reads the ERP sales table into app.sales_inv and refreshes its rollups. Run after every ERP load: node --env-file=.env.local scripts/refresh-sales.mjs
import pg from "pg";
const c = new pg.Client({ host: process.env.PGHOST, port: Number(process.env.PGPORT || 5432), database: process.env.PGDATABASE, user: process.env.PGUSER, password: process.env.PGPASSWORD, ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : false });
await c.connect();
const t0 = Date.now();
// shortcut: app.sales_inv has no unique key (real lines repeat), so it cannot refresh CONCURRENTLY: raw-line queries wait until it finishes. Run this in a quiet window; upgrade by splitting closed years into their own table.
await c.query("REFRESH MATERIALIZED VIEW app.sales_inv");
console.log(`app.sales_inv refreshed in ${Date.now() - t0}ms:`, (await c.query("SELECT count(*) FROM app.sales_inv")).rows[0]);
const ROLLUPS = [
  "app.sales_do",
  "app.sales_returns_reasons",
  "app.sales_daily",
  "app.sales_daily_dims",
  "app.sales_customer_daily",
  "app.sales_salesman_daily",
  "app.sales_doc_routes",
  "app.sales_doc_types",
  "app.sales_stats_monthly",
  "app.sales_item_daily",
  "app.sales_trading_lines",
];
const failed = [];
for (const view of ROLLUPS) {
  const { rows: [exists] } = await c.query("SELECT to_regclass($1)::text AS reg", [view]);
  if (exists?.reg) {
    const started = Date.now();
    let mode = "CONCURRENTLY";
    try {
      await c.query(`REFRESH MATERIALIZED VIEW CONCURRENTLY ${view}`);
    } catch (error) {
      // Fall back to a standard refresh if the unique index or initial population is not in place yet. The reason is printed so a real fault is not hidden.
      console.warn(`${view}: concurrent refresh failed (${error.message}); trying a blocking refresh.`);
      mode = "blocking";
      try {
        await c.query(`REFRESH MATERIALIZED VIEW ${view}`);
      } catch (blockingError) {
        // One broken rollup must not stop the others from refreshing; the script still exits with an error at the end.
        console.error(`${view}: REFRESH FAILED (${blockingError.message}).`);
        failed.push(view);
        continue;
      }
    }
    console.log(`${view} refreshed (${mode}) in ${Date.now() - started}ms:`, (await c.query(`SELECT count(*) FROM ${view}`)).rows[0]);
  }
}
await c.end();
if (failed.length) {
  console.error(`Refresh incomplete, these rollups still hold old data: ${failed.join(", ")}. The app cache was not cleared.`);
  process.exit(1);
}
// Ask the running app to drop its cached sales results and rebuild them, so pages show the new numbers at once.
const token = process.env.MAIL_IMPORT_TOKEN;
if (!token) {
  console.log("Done. MAIL_IMPORT_TOKEN is not set, so the app's cache was not cleared: click 'Warm cache' in /admin/data-status.");
} else {
  try {
    const res = await fetch(`${process.env.APP_URL ?? `http://localhost:${process.env.PORT || 3000}`}/api/warm-sales`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(300_000) });
    console.log(res.ok ? `Done. App cache cleared and warmed: ${JSON.stringify(await res.json())}` : `Done, but the app answered ${res.status}: click 'Warm cache' in /admin/data-status.`);
  } catch (error) {
    console.log(`Done, but the app could not be reached (${error.message}): click 'Warm cache' in /admin/data-status once it is running.`);
  }
}
