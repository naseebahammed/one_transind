// Reads the "Customerwise Sales - Rebate/Progressive Rebate Calculation" pivot export: one row per accountant, customer group and department code for a period. Amounts in QAR.
// Pure (no database) so `node --test` can load it. Subtotal and Grand Total rows are skipped, never loaded.
import { roundMoney } from "./money.ts";

export type CustomerRebate = {
  accountant: string;
  group: string;
  deptCode: string;
  saleValue: number;
  rebateValue: number;
  progressiveRebateValue: number;
};

const cellText = (c: unknown) => String(c ?? "").replace(/\s+/g, " ").trim();
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function amount(c: unknown, where: string): number {
  if (typeof c === "number") return roundMoney(c);
  const t = cellText(c);
  if (!t) return 0;
  const parsed = Number(t.replace(/,/g, ""));
  if (!Number.isFinite(parsed)) throw new Error(`${where}: "${t}" is not a number.`);
  return roundMoney(parsed);
}

/** The value next to a label such as "Period From." in the top block of the sheet, as YYYY-MM-DD. */
function periodDate(grid: unknown[][], label: string): string | null {
  const row = grid.find((r) => cellText(r[0]).toLowerCase().replace(/\.$/, "") === label);
  const value = row ? cellText(row[1]) : "";
  return ISO_DATE.test(value) ? value : null;
}

export function parseCustomerRebate(grid: unknown[][]): { periodFrom: string | null; periodTo: string | null; rows: CustomerRebate[]; errors: string[] } {
  const periodFrom = periodDate(grid, "period from"), periodTo = periodDate(grid, "period to");
  const head = grid.findIndex((r) => cellText(r[0]).toLowerCase().startsWith("accountant") && cellText(r[1]).toLowerCase().startsWith("group"));
  if (!periodFrom || !periodTo) return { periodFrom, periodTo, rows: [], errors: ["The 'Period From' and 'Period To' dates at the top of the sheet are missing."] };
  if (head < 0) return { periodFrom, periodTo, rows: [], errors: ["No 'Accountant' / 'Group' header row found."] };
  const column = (name: string) => grid[head].findIndex((c) => cellText(c).toLowerCase().replace(/\.$/, "").startsWith(name));
  const [dept, sale, rebate, progressive] = [column("dept code"), column("sum of sale value"), column("sum of rebate_value"), column("prog rebate value")];
  if ([dept, sale, rebate, progressive].some((i) => i < 0)) return { periodFrom, periodTo, rows: [], errors: ["Missing a Dept Code, Sale Value, Rebate Value or Prog Rebate Value column."] };

  const rows: CustomerRebate[] = [], errors: string[] = [], seen = new Set<string>();
  let accountant = "";
  for (let i = head + 1; i < grid.length; i++) {
    const first = cellText(grid[i][0]), group = cellText(grid[i][1]), deptCode = cellText(grid[i][dept]);
    if (/total$/i.test(first)) continue; // "NAYEEM Total", "Grand Total"
    if (first) accountant = first;
    if (!group || !deptCode) continue; // blank or subtotal line
    try {
      const key = `${accountant}|${group}|${deptCode}`;
      if (seen.has(key)) throw new Error(`Row ${i + 1}: ${accountant} / ${group} / ${deptCode} appears twice.`);
      seen.add(key);
      rows.push({
        accountant, group, deptCode,
        saleValue: amount(grid[i][sale], `Row ${i + 1} (sale value)`),
        rebateValue: amount(grid[i][rebate], `Row ${i + 1} (rebate value)`),
        progressiveRebateValue: amount(grid[i][progressive], `Row ${i + 1} (progressive rebate)`),
      });
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  if (!rows.length && !errors.length) errors.push("No rebate rows found.");
  return { periodFrom, periodTo, rows, errors };
}
