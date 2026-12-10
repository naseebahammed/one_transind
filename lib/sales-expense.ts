// Reads the sales-expense workbook (two pivot sheets of the same ERP postings): by customer ("ANALYSIS") and by ledger ("LEDGER_CODE"), each split by document code (LF, DS, DP, SD...). Amounts in QAR, costs negative.
// Pure (no database) so `node --test` can load it. Each sheet's Grand Total column and row are ignored, never loaded.
import { roundMoney } from "./money.ts";

export type SalesExpenseBreakdown = "customer" | "ledger";
export type SalesExpense = { breakdown: SalesExpenseBreakdown; label: string; docCode: string; amount: number };

const cellText = (c: unknown) => String(c ?? "").replace(/\s+/g, " ").trim();

function amount(c: unknown, where: string): number {
  if (typeof c === "number") return roundMoney(c);
  const t = cellText(c);
  if (!t) return 0;
  const parsed = Number(t.replace(/,/g, ""));
  if (!Number.isFinite(parsed)) throw new Error(`${where}: "${t}" is not a number.`);
  return roundMoney(parsed);
}

/** One pivot sheet. The header row is the one holding a "Grand Total" cell; its first cell says which breakdown the sheet is. */
function parseSheet(grid: unknown[][], sheetName: string): { rows: SalesExpense[]; errors: string[] } {
  const head = grid.findIndex((r) => r.some((c) => /^grand total$/i.test(cellText(c))));
  if (head < 0) return { rows: [], errors: [`${sheetName}: no header row with a 'Grand Total' column.`] };
  const kind = cellText(grid[head][0]).toLowerCase();
  const breakdown: SalesExpenseBreakdown | null = kind === "analysis" ? "customer" : kind === "ledger_code" ? "ledger" : null;
  if (!breakdown) return { rows: [], errors: [`${sheetName}: the first heading must be ANALYSIS or LEDGER_CODE, not '${cellText(grid[head][0])}'.`] };
  const totalAt = grid[head].findIndex((c) => /^grand total$/i.test(cellText(c)));
  const docCodes = grid[head].slice(1, totalAt).map(cellText);
  if (!docCodes.length || docCodes.some((d) => !d)) return { rows: [], errors: [`${sheetName}: document code headings (LF, DS...) are missing.`] };

  const rows: SalesExpense[] = [], errors: string[] = [], seen = new Set<string>();
  for (let i = head + 1; i < grid.length; i++) {
    const label = cellText(grid[i][0]);
    if (!label || /^grand total$/i.test(label)) continue;
    try {
      if (seen.has(label)) throw new Error(`${sheetName} row ${i + 1}: ${label} appears twice.`);
      seen.add(label);
      docCodes.forEach((docCode, n) => {
        const value = amount(grid[i][n + 1], `${sheetName} row ${i + 1} (${docCode})`);
        if (value) rows.push({ breakdown, label, docCode, amount: value }); // blank pivot cells mean nothing posted
      });
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return { rows, errors };
}

export function parseSalesExpense(sheets: { name: string; grid: unknown[][] }[]): { rows: SalesExpense[]; errors: string[] } {
  const rows: SalesExpense[] = [], errors: string[] = [];
  for (const sheet of sheets) {
    const parsed = parseSheet(sheet.grid, sheet.name);
    rows.push(...parsed.rows);
    errors.push(...parsed.errors);
  }
  if (!errors.length && !rows.length) errors.push("No sales expense rows found.");
  return { rows, errors };
}
