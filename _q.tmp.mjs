import pg from "pg";
const c = new pg.Client(); await c.connect();
const q = async (s) => { try { console.log(s, "=>", JSON.stringify((await c.query(s)).rows[0])); } catch (e) { console.log(s, "ERR", e.message); } };
await q(`SELECT MAX("DOC_DATE")::text d, MAX("CREATED_DATE")::text created FROM public.invs_fdd_fnb_sales_do_t`);
await q(`SELECT count(*) FROM public.invs_fdd_fnb_sales_do_t WHERE "DOC_DATE" >= '2026-12-01'`);
await q(`SELECT count(*) FROM app.sales_do WHERE "DOC_DATE" >= '2026-12-01'`);
await q(`SELECT now()::text now`);
await c.end();
