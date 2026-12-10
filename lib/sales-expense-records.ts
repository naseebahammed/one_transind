import { q } from "@/lib/db";
import type { SalesExpense } from "@/lib/sales-expense";

export const SALES_EXPENSE_CACHE_TAG = "sales-expense";

/** Replaces every row of the month, so re-uploading the same report does not double-count. `period` is the first day of the month. */
export async function saveSalesExpense(period: string, rows: SalesExpense[]) {
  if (!rows.length) return 0;
  await q(
    `WITH gone AS (DELETE FROM app.sales_expenses WHERE period = $1::date)
     INSERT INTO app.sales_expenses(period, breakdown, label, doc_code, amount)
     SELECT $1::date, * FROM unnest($2::text[], $3::text[], $4::text[], $5::numeric[])`,
    [period, rows.map((r) => r.breakdown), rows.map((r) => r.label), rows.map((r) => r.docCode), rows.map((r) => r.amount)],
  );
  return rows.length;
}
