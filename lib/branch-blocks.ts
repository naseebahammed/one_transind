// Reads a monthly sales workbook with the branches side by side (Top Perfume): row 1 title, row 2 branch names over blocks of channel columns, row 3 channel names, dates in column A, a Total column.
// Ported from the dsr app's branchBlocksFromWorkbook. Pure (no database) so `node --test` can load it.
import type ExcelJS from "exceljs";
import { cellDate, num, type ImportIssue, type ReceiptRow } from "./report-parsers.ts";

const text = (value: ExcelJS.CellValue) => String((value && typeof value === "object" && "result" in value ? value.result : value) ?? "").replace(/\s+/g, " ").trim();

/** Rows per branch, shaped like a Daily Sales Deposit (date, channel, value). Null when the sheet is not this layout or has no dated rows.
 *  A blank cell is skipped (not submitted); a 0 is kept (a real zero). Days after the last day with a figure are the unfilled rest of the month and are skipped.
 *  shortcut: only the first sheet is read, with the headers in rows 2 and 3; upgrade if a company sends one sheet per month. fromYear leaves out older days. */
export function branchBlocksFromWorkbook(wb: ExcelJS.Workbook, fromYear = 0) {
  const ws = wb.worksheets[0];
  if (!ws) return null;
  const sheet = ws.name.trim(), names = ws.getRow(2), heads = ws.getRow(3);
  if (/^s\.?\s*no/i.test(text(names.getCell(1).value))) return null; // a serial-number column, not dates (the 120 Al Sadd 1 BHK / 2 BHK report)
  const branchNames: string[] = [], channels: { column: number; line: string; branch: number }[] = [];
  let hasTotal = false;
  for (let c = 2; c <= ws.columnCount; c++) {
    const name = text(names.getCell(c).value), head = text(heads.getCell(c).value);
    if (name && name !== branchNames.at(-1)) branchNames.push(name); // a merged heading repeats its name across the block
    if (!branchNames.length) continue; // skip leading columns with no branch heading (e.g. Marketing Exp.)
    if (/total/i.test(head)) hasTotal = true; // every total (block, sub, grand) is skipped: counting it would double the sales
    else if (head) channels.push({ column: c, line: head[0].toUpperCase() + head.slice(1).toLowerCase(), branch: branchNames.length - 1 });
  }
  if (!hasTotal || !channels.length) return null;

  type Day = { date: string; values: { branch: number; line: string; value: number }[] };
  const issues: ImportIssue[] = [], days: Day[] = [], seen = new Set<string>();
  ws.eachRow({ includeEmpty: false }, (row, i) => {
    if (i <= 3) return;
    const where = `${sheet}, row ${i}`;
    try {
      const date = cellDate(row.getCell(1).value, where);
      if (!date) return; // the Grand Total row, notes
      const values: Day["values"] = [];
      for (const { column, line, branch } of channels) {
        const value = num(row.getCell(column).value, `${where}, ${line}`);
        if (value !== null) values.push({ branch, line, value });
      }
      if (seen.has(date)) throw new Error(`${where}: the date ${date} appears twice. Correct the dates.`);
      seen.add(date);
      days.push({ date, values });
    } catch (e) {
      issues.push({ sheet, row: i, reason: (e as Error).message, loaded: false });
    }
  });
  const last = days.findLastIndex((d) => d.values.some((v) => v.value !== 0));
  const kept = days.slice(0, last + 1).filter((d) => d.date >= String(fromYear));
  if (!kept.length) return null;
  const branches = branchNames.map((name, index) => ({ name, rows: kept.flatMap((d) => d.values.filter((v) => v.branch === index).map((v): ReceiptRow => ({ date: d.date, line: v.line, value: v.value }))) })).filter((b) => b.rows.length);
  return { title: text(ws.getRow(1).getCell(1).value), branches, issues, rowsRead: kept.length };
}
