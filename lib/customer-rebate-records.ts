import type { CustomerRebate } from "@/lib/customer-rebate";
import { q } from "@/lib/db";

export const CUSTOMER_REBATE_CACHE_TAG = "customer-rebate";

/** Replaces every row of the period, so re-uploading the same report does not double-count. */
export async function saveCustomerRebate(periodFrom: string, periodTo: string, rows: CustomerRebate[]) {
  if (!rows.length) return 0;
  await q(
    `WITH gone AS (DELETE FROM app.customer_rebates WHERE period_from = $1::date AND period_to = $2::date)
     INSERT INTO app.customer_rebates(period_from, period_to, accountant, group_name, dept_code, sale_value, rebate_value, progressive_rebate_value)
     SELECT $1::date, $2::date, * FROM unnest($3::text[], $4::text[], $5::text[], $6::numeric[], $7::numeric[], $8::numeric[])`,
    [periodFrom, periodTo, rows.map((r) => r.accountant), rows.map((r) => r.group), rows.map((r) => r.deptCode), rows.map((r) => r.saleValue), rows.map((r) => r.rebateValue), rows.map((r) => r.progressiveRebateValue)],
  );
  return rows.length;
}
