import assert from "node:assert/strict";
import test from "node:test";
import { parseBrandWise, parseManagerReport, parseManagerTracking } from "./sales-reports.ts";

test("brand wise reads the month from the header and stops at Total", () => {
  const sheets = [{ name: "Brand Wise Sale", grid: [
    ["", 26], ["", 24], [],
    ["Brand", "Nov 2026 Sales", "Target to date", null, "Budget", null, "LY to date", null, "LY"],
    ["Lays", 100.456, 90, null, 120, null, 80, null, 110],
    ["Total", 100, 90],
    ["Ignored", 1],
  ] }];
  assert.deepEqual(parseBrandWise(sheets), { period: "2026-11-01", totalDays: 26, completedDays: 24, rows: [{ brand: "LAYS", sales: 100.46, budgetToDate: 90, budget: 120, lastYearToDate: 80, lastYear: 110 }] });
});

test("brand wise refuses a sheet without a readable month", () => {
  assert.throws(() => parseBrandWise([{ name: "Brand Wise Sale", grid: [[], [], ["Brand", "Sales"], ["Lays", 1]] }]), /cannot read the month/);
});

test("manager report adds the daily rows per manager and takes the month from the first day", () => {
  const sheets = [
    { name: "Consolidated", grid: [["MANAGER", "BUDGET", "TARGET", "SALES"], ["1. Sajid", 1000, 800, 700], ["GRAND TOTAL", 1000]] },
    { name: "DO data", grid: [["Manger", "DOC_DATE", "Sum(NET_SALES)"], ["2. Sajid", "2026-11-02", 10], ["Sajid", "2026-11-02", 5.5], ["Sajid", "2026-11-03", 1], [null, "2026-11-03", 9]] },
  ];
  const report = parseManagerReport(sheets);
  assert.equal(report.period, "2026-11-01");
  assert.deepEqual(report.rows, [{ manager: "SAJID", budget: 1000, targetToDate: 800, sales: 700 }]);
  assert.deepEqual(report.daily, [{ manager: "SAJID", day: "2026-11-02", sales: 15.5 }, { manager: "SAJID", day: "2026-11-03", sales: 1 }]);
});

test("manager tracking needs the RV Data sheet to name the month", () => {
  const tracking = { name: "Sheet1", grid: [[null, null, 26], [null, null, 24], ["MANAGER", "BUDGET", "TARGET", "ACH", null, "BAL", "REQ", null, null, "TILL", "YEST"], ["Ray", 10, 8, 7, null, 3, 1, null, null, 6, 1], ["GRAND TOTAL"]] };
  assert.throws(() => parseManagerTracking([tracking]), /RV Data/);
  const full = parseManagerTracking([tracking, { name: "RV Data", grid: [["DOC_DATE"], ["2026-11-05"], ["2026-11-02"]] }]);
  assert.equal(full.period, "2026-11-01");
  assert.deepEqual(full.rows, [{ manager: "RAY", budget: 10, targetToDate: 8, achievement: 7, balance: 3, dailyRequired: 1, tillYesterday: 6, yesterday: 1 }]);
  assert.equal(full.timeGone, 24);
});
