import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { projectSalesFromWorkbook } from "./project-sales.ts";

const fill = (ws: ExcelJS.Worksheet, grid: unknown[][]) => grid.forEach((r, i) => r.forEach((v, n) => { if (v !== null) ws.getCell(1 + i, 1 + n).value = v as ExcelJS.CellValue; }));
const book = (sheet1: unknown[][], main: unknown[][]) => { const wb = new ExcelJS.Workbook(); fill(wb.addWorksheet("Sheet1"), sheet1); fill(wb.addWorksheet("Project wise report"), main); return wb; };
const june = new Date(Date.UTC(2026, 5, 1)), may = new Date(Date.UTC(2026, 4, 1));

test("project sales: Sheet1 gives the project names, the main sheet adds later months for Clove, blanks are skipped and zeros kept", () => {
  const { rows, issues } = projectSalesFromWorkbook(book(
    [[], [], ["Posting Date", "Dept Code", "Project", june, may],
      ["Clove Company", "QN", "Qatar News Agency", -2100, 2200], ["Clove Company", "01", "General Administration CV", 0, null], ["Clove Total", null, null, -2100, 2200],
      ["Top Clean", null, null, null, null], ["Top Clean", "DB", "Doha Bank", 424556, 426143], ["Top Clean Total", null, null, 424556, 426143], ["Grand Total", null, null, 1, 1]],
    [[], [], [], [], ["", "", "", "Oct-26", "Jun-26"], ["Sum of Tran. Amount"], ["Posting Date", "Acc. Name", "Dept Code", "202610", "202606"],
      ["Clove Company", null, null, 2300, -2100], ["6010", "SALES - CREDIT", "QN", 2300, -2100], [null, null, "99", 5, null], ["6010 Total", null, null, 2305, -2100], ["Grand Total", null, null, 2305, -2100]]));
  const clove = rows.filter((r) => r.company === "Clove Company");
  assert.deepEqual(clove.map((r) => [r.period.slice(0, 7), r.deptCode, r.project, r.amount]), [
    ["2026-05", "QN", "Qatar News Agency", 2200], ["2026-06", "01", "General Administration CV", 0], ["2026-06", "QN", "Qatar News Agency", -2100], ["2026-10", "99", "99", 5], ["2026-10", "QN", "Qatar News Agency", 2300]]);
  assert.equal(rows.filter((r) => r.company === "Top Clean").length, 2);
  assert.equal(rows.length, 7); // no total or heading lines
  assert.equal(issues.length, 1); // department 99 has no project name
});

test("project sales: a month on both sheets that disagrees is reported and Sheet1 wins", () => {
  const { rows, issues } = projectSalesFromWorkbook(book(
    [["Posting Date", "Dept Code", "Project", june], ["Clove Company", "QN", "Qatar News Agency", 100]],
    [["Posting Date", "Acc. Name", "Dept Code", "202606"], ["Clove Company", null, null, 90], ["6010", "SALES - CREDIT", "QN", 90]]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, 100);
  assert.match(issues[0], /is 90 here but 100/);
});
