import pg0 from "pg"; const pg = new pg0.Pool({ host: process.env.PGHOST, port: Number(process.env.PGPORT || 5432), database: process.env.PGDATABASE, user: process.env.PGUSER, password: process.env.PGPASSWORD, ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : false, max: 2 });

// Builds the same JSON the v2 trading dashboard reads from data/v2/data/sales.json, but live from app.sales_trading_lines (see the README in the v2 folder for what each k-table means).
// Money is excl. VAT; returns are credit notes whose reason is Damaged or Expired (returnGroup 1 and 2).

const MEASURES = "round(sum(net))::float8, round(sum(returns_value))::float8, round(sum(cost))::float8, round(sum(quantity))::float8, round(sum(returns_quantity))::float8";

type Row = (string | number)[];

// One temp table with the cleaned lines, so the ten summary queries below do not each rescan 4.8 M rows.
const CLEAN_LINES = `CREATE TEMP TABLE u ON COMMIT DROP AS
  SELECT to_char("DOC_DATE", 'YYYY-MM') AS month, to_char("DOC_DATE", 'YYYY-MM-DD') AS day,
    coalesce(nullif(trim("OP_TYPE"), ''), 'NA') AS op, coalesce(nullif(trim("CUST_CATEGORY"), ''), 'NA') AS ch, coalesce(nullif(trim("SALE_TYPE_NAME"), ''), 'NA') AS st,
    coalesce(nullif(trim("TYPE_OF_ITEM"), ''), 'NA') AS it, coalesce(nullif(trim("BRAND"), ''), 'NA') AS brand,
    "ITEM_CODE"::text AS ic, "ITEM_NAME" AS item_name, "PACKING" AS pack, "CUST_NO"::text AS cc, "CUST_NAME" AS customer_name, coalesce(nullif(trim("GROUP_NAME"), ''), 'NA') AS customer_group,
    coalesce(nullif(trim("SMAN_CODE"), ''), 'NA') AS sc, coalesce(nullif(trim("SMAN_NAME"), ''), 'NA') AS salesman_name,
    g.return_group AS rg,
    CASE WHEN "DOC_TYPE" = 'CR' THEN coalesce("SALES_RET_REASON_CODE", '') || ' | ' || coalesce(nullif("SALES_RET_REASON_DESC", ''), 'UNSPECIFIED') ELSE '' END AS rd,
    coalesce("NET_AMOUNT", 0) AS net, CASE WHEN g.return_group IN (1, 2) THEN coalesce("NET_AMOUNT", 0) ELSE 0 END AS returns_value,
    coalesce("NET_COST", 0) AS cost, coalesce("QTY_PCS", 0) AS quantity, CASE WHEN g.return_group IN (1, 2) THEN coalesce("QTY_PCS", 0) ELSE 0 END AS returns_quantity,
    upper(regexp_replace(trim(coalesce("DRIVER_NAME", '')), '\\s+', ' ', 'g')) AS driver, "DOC_NO" AS doc_no
  FROM app.sales_trading_lines,
  LATERAL (SELECT CASE WHEN "DOC_TYPE" <> 'CR' THEN 0 WHEN upper(coalesce("SALES_RET_REASON_DESC", '')) LIKE '%NEAR%' THEN 3 WHEN upper(coalesce("SALES_RET_REASON_DESC", '')) LIKE '%EXPIR%' THEN 2
                  WHEN upper(coalesce("SALES_RET_REASON_DESC", '')) LIKE '%DAMAGE%' THEN 1 ELSE 3 END AS return_group) g
  WHERE "DOC_DATE" IS NOT NULL`;

export async function buildTradingSales() {
  const client = await pg.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '300s'");
    await client.query(CLEAN_LINES);
    const query = async (text: string) => (await client.query({ text, rowMode: "array" })).rows as unknown[][];
    const strings = async (text: string) => (await query(text)).map((r) => String(r[0]));
    // Maps the first columns of each row to their dictionary index and keeps the rest as whole numbers.
    const rows = async (text: string, maps: ((value: string) => number)[]): Promise<Row[]> =>
      (await query(text)).map((r) => [...maps.map((map, i) => map(String(r[i]))), ...r.slice(maps.length).map((x) => Number(x) || 0)]);
    const indexOf = (list: string[]) => { const index = new Map(list.map((v, i) => [v, i])); return (value: string) => index.get(value) as number; };

    const months = (await strings("SELECT DISTINCT month FROM u")).sort();
    const years = [...new Set(months.map((m) => m.slice(0, 4)))].sort();
    const month = indexOf(months), yearOnly = (value: string) => years.indexOf(value);
    const quantityMonths = (await strings("SELECT month FROM u GROUP BY month HAVING sum(abs(quantity)) > 0")).map(month);
    const returnMonths = (await strings("SELECT month FROM u GROUP BY month HAVING bool_or(rd <> '' AND rd NOT LIKE 'NA |%')")).map(month).sort((a, b) => a - b);
    const dims: Record<string, string[]> = {};
    for (const column of ["op", "ch", "st", "it", "brand"]) dims[column] = (await strings(`SELECT DISTINCT ${column} FROM u`)).sort();
    const dim = (column: string) => indexOf(dims[column]);

    const k1 = await rows(`SELECT month, op, ch, st, it, brand, rg, ${MEASURES} FROM u GROUP BY 1,2,3,4,5,6,7`, [month, dim("op"), dim("ch"), dim("st"), dim("it"), dim("brand"), Number]);

    const itemRows = (await query(`SELECT ic, max(item_name), (array_agg(brand ORDER BY abs(net) DESC))[1], (array_agg(it ORDER BY abs(net) DESC))[1], max(pack) FROM u WHERE ic IS NOT NULL GROUP BY ic`)).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));
    const item = indexOf(itemRows.map((r) => String(r[0])));
    const items = itemRows.map((r) => [String(r[0]), String(r[1] ?? ""), dim("brand")(String(r[2])), dim("it")(String(r[3])), String(r[4] ?? "")]);
    const k2 = await rows(`SELECT ic, month, op, ${MEASURES} FROM u WHERE ic IS NOT NULL GROUP BY 1,2,3`, [item, month, dim("op")]);

    const customerRows = (await query(`SELECT cc, max(customer_name), max(customer_group), (array_agg(ch ORDER BY abs(net) DESC))[1] FROM u WHERE cc IS NOT NULL GROUP BY cc`)).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));
    const customer = indexOf(customerRows.map((r) => String(r[0])));
    const custs = customerRows.map((r) => [String(r[0]), String(r[1] ?? ""), String(r[2]), dim("ch")(String(r[3]))]);
    const k3 = await rows(`SELECT cc, month, op, ${MEASURES} FROM u WHERE cc IS NOT NULL GROUP BY 1,2,3`, [customer, month, dim("op")]);

    const salesmanRows = (await query(`SELECT sc, max(salesman_name) FROM u WHERE sc <> 'NA' GROUP BY sc`)).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));
    const salesman = indexOf(salesmanRows.map((r) => String(r[0])));
    const smen = salesmanRows.map((r) => [String(r[0]), String(r[1])]);
    const k4 = await rows(`SELECT sc, month, op, ${MEASURES}, count(DISTINCT CASE WHEN net > 0 THEN cc END)::int, count(DISTINCT CASE WHEN net > 0 THEN ic END)::int FROM u WHERE sc <> 'NA' GROUP BY 1,2,3`, [salesman, month, dim("op")]);
    const k5 = await rows(`SELECT sc, cc, left(month, 4), round(sum(net))::float8, round(sum(returns_value))::float8 FROM u WHERE sc <> 'NA' AND cc IS NOT NULL GROUP BY 1,2,3 HAVING round(sum(net)) <> 0`, [salesman, customer, yearOnly]);
    const k5b = await rows(`SELECT sc, brand, left(month, 4), round(sum(net))::float8, round(sum(returns_value))::float8 FROM u WHERE sc <> 'NA' GROUP BY 1,2,3 HAVING round(sum(net)) <> 0`, [salesman, dim("brand"), yearOnly]);
    const k7 = await rows(`SELECT sc, ic, left(month, 4), round(sum(net))::float8, round(sum(quantity))::float8, round(sum(returns_value))::float8 FROM u WHERE sc <> 'NA' AND ic IS NOT NULL GROUP BY 1,2,3 HAVING round(sum(net)) <> 0 OR round(sum(quantity)) <> 0`, [salesman, item, yearOnly]);

    const rdl = (await query(`SELECT rd, max(rg) FROM u WHERE rd <> '' AND returns_value <> 0 GROUP BY rd ORDER BY 1`)).map((r) => [String(r[0]), Number(r[1])]);
    const reason = indexOf(rdl.map((r) => String(r[0])));
    const k6 = await rows(`SELECT month, op, ch, rd, round(sum(returns_value))::float8, round(sum(returns_quantity))::float8 FROM u WHERE returns_value <> 0 GROUP BY 1,2,3,4`, [month, dim("op"), dim("ch"), reason]);
    const k8 = await rows(`SELECT ic, cc, month, round(sum(returns_value))::float8, round(sum(returns_quantity))::float8 FROM u WHERE returns_value <> 0 AND ic IS NOT NULL AND cc IS NOT NULL GROUP BY 1,2,3 HAVING abs(round(sum(returns_value))) >= 100`, [item, customer, month]);

    const lastDate = (await strings("SELECT max(day) FROM u"))[0];
    const [lastYear, lastMonth, lastDay] = lastDate.split("-").map(Number);
    const partial = lastDay < new Date(lastYear, lastMonth, 0).getDate() ? [month(lastDate.slice(0, 7))] : [];
    const drivers = (await strings("SELECT DISTINCT driver FROM u WHERE driver <> ''")).sort();
    const driver = indexOf(drivers);
    const k9 = await rows(`SELECT driver, month, round(sum(CASE WHEN net > 0 THEN net ELSE 0 END))::float8, count(DISTINCT CASE WHEN net > 0 THEN doc_no END)::int, count(DISTINCT CASE WHEN net > 0 THEN cc END)::int, round(sum(returns_value))::float8 FROM u WHERE driver <> '' GROUP BY 1,2`, [driver, month]);

    await client.query("COMMIT");
    return { lastDate, drivers, k9, partial, months, years, qtyMonths: quantityMonths, retMonths: returnMonths, dims, rgs: ["Sales", "Damaged", "Expired", "Other"], k1, items, k2, custs, k3, smen, k4, k5, k5b, k7, rdl, k6, k8 };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

// shortcut: one cached copy per server process, rebuilt at most every 15 minutes (the sales view itself only changes when the refresh script runs); upgrade to the project's tagged cache if admins need an instant refresh.
const MAX_AGE = 15 * 60_000;
let cached: { at: number; json: Promise<string> } | undefined;
export function loadTradingSalesJson() {
  if (!cached || Date.now() - cached.at > MAX_AGE) {
    const entry = { at: Date.now(), json: buildTradingSales().then((data) => JSON.stringify(data)) };
    entry.json.catch(() => { if (cached === entry) cached = undefined; });
    cached = entry;
  }
  return cached.json;
}
