import { cacheLife, cacheTag } from "next/cache";
import type { CustomerRebate } from "@/lib/customer-rebate";
import { CUSTOMER_REBATE_CACHE_TAG } from "@/lib/customer-rebate-records";
import { pg } from "@/lib/pg";
import type { SalesExpense } from "@/lib/sales-expense";
import { SALES_EXPENSE_CACHE_TAG } from "@/lib/sales-expense-records";
import { serializeJsonPayload, type SerializedJsonPayload } from "@/lib/v2-trading-data";

export type CustomerRebatePeriod = { periodFrom: string; periodTo: string; rows: CustomerRebate[] };
export type CustomerRebateData = { periods: CustomerRebatePeriod[] }; // newest first
export type SalesExpenseMonth = { period: string; rows: SalesExpense[] };
export type SalesExpenseData = { months: SalesExpenseMonth[] }; // newest first

/** Groups rows (already sorted newest first) by a key, keeping that order. */
function groupBy<T>(rows: T[], key: (row: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const list = groups.get(key(row)) ?? [];
    list.push(row);
    groups.set(key(row), list);
  }
  return [...groups];
}

export async function loadCustomerRebatePayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(CUSTOMER_REBATE_CACHE_TAG);
  cacheLife("hours");
  type Row = CustomerRebate & { periodFrom: string; periodTo: string };
  const { rows } = await pg.query<Row>(
    `SELECT to_char(period_from, 'YYYY-MM-DD') AS "periodFrom", to_char(period_to, 'YYYY-MM-DD') AS "periodTo", accountant, group_name AS "group", dept_code AS "deptCode",
            sale_value::float8 AS "saleValue", rebate_value::float8 AS "rebateValue", progressive_rebate_value::float8 AS "progressiveRebateValue"
     FROM app.customer_rebates ORDER BY period_from DESC, period_to DESC, accountant, group_name, dept_code`,
  );
  const periods = groupBy(rows, (r) => `${r.periodFrom}|${r.periodTo}`).map(([, list]) => ({
    periodFrom: list[0].periodFrom,
    periodTo: list[0].periodTo,
    rows: list.map(({ accountant, group, deptCode, saleValue, rebateValue, progressiveRebateValue }) => ({ accountant, group, deptCode, saleValue, rebateValue, progressiveRebateValue })),
  }));
  return serializeJsonPayload({ periods } satisfies CustomerRebateData);
}

export async function loadSalesExpensePayload(): Promise<SerializedJsonPayload> {
  "use cache";
  cacheTag(SALES_EXPENSE_CACHE_TAG);
  cacheLife("hours");
  type Row = SalesExpense & { period: string };
  const { rows } = await pg.query<Row>(
    `SELECT to_char(period, 'YYYY-MM-DD') AS period, breakdown, label, doc_code AS "docCode", amount::float8 AS amount
     FROM app.sales_expenses ORDER BY period DESC, breakdown, label, doc_code`,
  );
  const months = groupBy(rows, (r) => r.period).map(([period, list]) => ({
    period,
    rows: list.map(({ breakdown, label, docCode, amount }) => ({ breakdown, label, docCode, amount })),
  }));
  return serializeJsonPayload({ months } satisfies SalesExpenseData);
}
