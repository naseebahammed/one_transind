// Pure (no imports) so `node --test` can load it without the Next alias setup.
// Trading and Sales show posted sales plus finalized delivery orders (DO, not yet delivered and posted). The DO lines live in app.sales_do, with the same columns as app.sales_inv.

/** Columns of each sales source, so a union with app.sales_do lines up whichever rollup the query reads. */
export const SALES_COLUMNS = {
  summary: ["DOC_DATE", "DEPT_CODE", "DOC_TYPE", "NET_AMOUNT", "NET_COST"],
  dims: ["DOC_DATE", "DEPT_CODE", "GROUP_NAME", "BRAND", "DOC_TYPE", "NET_AMOUNT", "NET_COST", "QTY_PCS"],
  customer: ["DOC_DATE", "CUST_NO", "BRAND", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "NET_AMOUNT", "NET_COST", "QTY_PCS"],
  lines: ["DOC_DATE", "DOC_TYPE", "DOC_NO", "CUST_NO", "CUST_NAME", "CUST_CATEGORY", "GROUP_NAME", "BRAND", "ITEM_CODE", "ITEM_NAME", "SUPPLIER_NAME", "SMAN_NAME", "DEPT_CODE", "ROUTE_DESC", "DRIVER_NAME", "QTY_PCS", "NET_AMOUNT", "NET_COST"],
} as const;

/** FROM-clause source (alias `s`): the given source plus the finalized DO lines. `base` is a table name or a parenthesised subquery without alias. */
export function withFinalizedDo(base: string, columns: readonly string[]): string {
  const list = columns.map((c) => `"${c}"`).join(", ");
  return `(SELECT ${list} FROM ${base} posted UNION ALL SELECT ${list} FROM app.sales_do) s`;
}
