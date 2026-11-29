// Reads the GL "Project wise report" workbook (sales account 6010 by company and department code) into monthly rows per company and project.
// Pure (no database) so `node --test` can load it.
import type ExcelJS from "exceljs";
import { num } from "./report-parsers.ts";

export type ProjectSalesRow = { company: string; period: string; deptCode: string; project: string; amount: number };

const text = (value: ExcelJS.CellValue) => String((value && typeof value === "object" && "result" in value ? value.result : value) ?? "").trim();
const isoMonth = (value: ExcelJS.CellValue) => {
  const x = value && typeof value === "object" && "result" in value ? value.result : value;
  if (x instanceof Date) return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const code = String(x ?? "").trim().match(/^(\d{4})(\d{2})$/); // a pivot heading such as 202610
  return code && +code[2] >= 1 && +code[2] <= 12 ? `${code[1]}-${code[2]}-01` : null;
};

/** "Sheet1" names every project (company, department code, project) for the months it shows; "Project wise report" carries Clove Company for more months
 *  but only by department code, so it borrows the project name from Sheet1. A month on both sheets must agree. Blank = no figure, 0 = a real zero.
 *  shortcut: the other pivots in the file mix companies under one department code (DB is both Top Clean and Top Quality), so they are not read; upgrade if the company splits are sent. */
export function projectSalesFromWorkbook(wb: ExcelJS.Workbook) {
  const rows = new Map<string, ProjectSalesRow>(), issues: string[] = [], names = new Map<string, string>();
  const key = (company: string, period: string, deptCode: string) => `${company.toLowerCase()}|${period}|${deptCode}`;
  const add = (row: ProjectSalesRow, where: string) => {
    const k = key(row.company, row.period, row.deptCode), other = rows.get(k);
    if (!other) rows.set(k, row);
    else if (Math.abs(other.amount - row.amount) > 0.01) issues.push(`${where}: ${row.company} ${row.deptCode} ${row.period.slice(0, 7)} is ${row.amount} here but ${other.amount} on the other sheet; kept ${other.amount}.`);
  };

  const sheet = wb.getWorksheet("Sheet1");
  if (sheet) {
    let head = 0;
    for (let i = 1; i <= 10 && !head; i++) if (/^posting date$/i.test(text(sheet.getRow(i).getCell(1).value)) && /^dept code$/i.test(text(sheet.getRow(i).getCell(2).value))) head = i;
    const months: { column: number; period: string }[] = [];
    if (head) for (let c = 4; c <= sheet.columnCount; c++) { const period = isoMonth(sheet.getRow(head).getCell(c).value); if (period) months.push({ column: c, period }); }
    for (let i = head + 1; head && i <= sheet.rowCount; i++) {
      const r = sheet.getRow(i), company = text(r.getCell(1).value), deptCode = text(r.getCell(2).value), project = text(r.getCell(3).value);
      if (!company || !deptCode || /total$/i.test(company)) continue; // a company heading or a total line
      names.set(`${company.toLowerCase()}|${deptCode}`, project || deptCode);
      for (const { column, period } of months) {
        try { const amount = num(r.getCell(column).value, `Sheet1 row ${i}`); if (amount !== null) add({ company, period, deptCode, project: project || deptCode, amount }, "Sheet1"); }
        catch (e) { issues.push((e as Error).message); }
      }
    }
  }

  const main = wb.getWorksheet("Project wise report");
  if (main) {
    let head = 0;
    for (let i = 1; i <= 12 && !head; i++) if (/^posting date$/i.test(text(main.getRow(i).getCell(1).value)) && /^dept code$/i.test(text(main.getRow(i).getCell(3).value))) head = i;
    const months: { column: number; period: string }[] = [];
    if (head) for (let c = 4; c <= main.columnCount; c++) { const period = isoMonth(main.getRow(head).getCell(c).value); if (period) months.push({ column: c, period }); }
    let company = "";
    for (let i = head + 1; head && i <= main.rowCount; i++) {
      const r = main.getRow(i), first = text(r.getCell(1).value), deptCode = text(r.getCell(3).value);
      if (!deptCode) { if (first && !/total$/i.test(first) && !/^\d+$/.test(first)) company = first; continue; } // a company heading; the account and total lines are skipped
      if (!company) continue;
      const project = names.get(`${company.toLowerCase()}|${deptCode}`);
      if (!project) { issues.push(`Project wise report row ${i}: no project name for ${company} department ${deptCode} (it is not on Sheet1), so its code is used.`); }
      for (const { column, period } of months) {
        try { const amount = num(r.getCell(column).value, `Project wise report row ${i}`); if (amount !== null) add({ company, period, deptCode, project: project ?? deptCode, amount }, "Project wise report"); }
        catch (e) { issues.push((e as Error).message); }
      }
    }
  }
  return { rows: [...rows.values()].sort((a, b) => a.company.localeCompare(b.company) || a.period.localeCompare(b.period) || a.deptCode.localeCompare(b.deptCode)), issues };
}
