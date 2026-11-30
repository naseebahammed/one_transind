import assert from "node:assert/strict";
import test from "node:test";
import { SALES_COLUMNS, withFinalizedDo } from "./sales-with-do.ts";

test("withFinalizedDo unions the source with app.sales_do on the same columns, aliased s", () => {
  const sql = withFinalizedDo("app.sales_daily", SALES_COLUMNS.summary);
  assert.equal(
    sql,
    `(SELECT "DOC_DATE", "DEPT_CODE", "DOC_TYPE", "NET_AMOUNT", "NET_COST" FROM app.sales_daily posted UNION ALL SELECT "DOC_DATE", "DEPT_CODE", "DOC_TYPE", "NET_AMOUNT", "NET_COST" FROM app.sales_do) s`,
  );
});

test("withFinalizedDo accepts a subquery source (manual rows added)", () => {
  assert.match(withFinalizedDo("(SELECT * FROM app.sales_inv UNION ALL SELECT 1)", SALES_COLUMNS.lines), /FROM \(SELECT \* FROM app\.sales_inv UNION ALL SELECT 1\) posted UNION ALL/);
});
