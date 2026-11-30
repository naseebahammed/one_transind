import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { branchBlocksFromWorkbook } from "./branch-blocks.ts";

const book = (grid: unknown[][]) => {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Sheet1");
  grid.forEach((r, i) => r.forEach((v, n) => { if (v !== null) ws.getCell(1 + i, 1 + n).value = v as ExcelJS.CellValue; }));
  return wb;
};
const head = [["Top Perfume sales"], ["Date", "Mall", null, null, "Outlet", null, null, null], [null, "Cash", "Card", "Total", "Cash", "Card", "Total", "Grand Total"]];

test("reads each branch's channels per day, keeps real zeros, drops the unfilled end of the month and the totals", () => {
  const r = branchBlocksFromWorkbook(book([...head,
    [new Date(Date.UTC(2026, 10, 1)), 10, 5, 15, 0, 0, 0, 15],
    [{ formula: "A4+1", result: new Date(Date.UTC(2026, 10, 2)) }, 20, 0, 20, 7, 3, 10, 30], // a formula date, as in the real files
    [new Date(Date.UTC(2026, 10, 3)), 0, 0, 0, 0, 0, 0, 0], // unfilled rest of the month
    ["Grand Total", 30, 5, 35, 7, 3, 10, 45]]))!;
  assert.equal(r.rowsRead, 2);
  assert.deepEqual(r.branches.map((b) => b.name), ["Mall", "Outlet"]);
  assert.deepEqual(r.branches[0].rows, [{ date: "2026-11-01", line: "Cash", value: 10 }, { date: "2026-11-01", line: "Card", value: 5 }, { date: "2026-11-02", line: "Cash", value: 20 }, { date: "2026-11-02", line: "Card", value: 0 }]);
  assert.equal(r.branches[1].rows.length, 4);
  assert.equal(r.issues.length, 0);
});

test("a sheet that is not this layout gives null", () => {
  assert.equal(branchBlocksFromWorkbook(book([["x"], ["S.No", "Revenue"], [null, "1 BHK"]])), null);
});

test("skips a leading non-branch column (such as Marketing Exp.) before the first branch", () => {
  const r = branchBlocksFromWorkbook(book([
    ["TOP PERFUME"],
    ["Date", null, "Bin Omran", "Bin Omran", "Bin Omran"],
    ["Date", "Marketing Exp.", "Cash", "CARD", "TOTAL"],
    [new Date(Date.UTC(2026, 10, 23)), "2,985.00", 435, 2599, 6019],
  ]))!;
  assert.equal(r.rowsRead, 1);
  assert.deepEqual(r.branches.map((b) => b.name), ["Bin Omran"]);
  assert.deepEqual(r.branches[0].rows, [{ date: "2026-11-23", line: "Cash", value: 435 }, { date: "2026-11-23", line: "Card", value: 2599 }]);
});
