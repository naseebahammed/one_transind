import assert from "node:assert/strict";
import test from "node:test";
import { parseFleetExpenses } from "./fleet-expenses.ts";

test("parseFleetExpenses reads both group and trading sheets, normalizes #N/A, and skips total rows", () => {
  const report = parseFleetExpenses([
    {
      name: "FLEET EXPENSE-2026",
      grid: [
        ["SL NO", "", "", "JANUARY", "JANUARY", "JANUARY", "JANUARY", "FEBRUARY", "FEBRUARY", "FEBRUARY", ""],
        ["SL NO", "PLATE NUMBER", "DIVISION", "MAINTENANCE", "AMC", "FUEL", "INSURANCE", "MAINTENANCE", "FUEL", "INSURANCE", "Total"],
        [1, "264217", "FLEET", 228.5, 200, 2245.68, 0, 1816.5, 1067.35, 0, 5558.03],
        [2, "225599", "#N/A", 0, 0, 519.32, 0, 0, 0, 0, 519.32],
        [3, "213813", "HEAD OFFICE", 0, 0, 0, 0, 0, 0, 0, { formula: "SUM(D5:J5)" }],
        ["", "", "", 228.5, 200, 2765, 0, 1816.5, 1067.35, 0, 6077.35],
        ["", "", "G: TOTAL", 6077.35],
      ],
    },
    {
      name: "Trading Com. Exp",
      grid: [
        ["", "", "", "", "2026-01-01", "2026-01-01", "2026-01-01", "2026-01-01", "2026-01-01"],
        ["Sl No", "Vehicle No", "Vehicle Type", "Division", "Maintenance", "Fuel", "Insurance", "Vehicle Legal", "TOTAL"],
        [1, "264217", "VAN", "NON FOOD", 28.5, 2245.68, null, null, 2274.18],
        ["", "INSURANCE PREPAID ALLOCATION", "", "", null, null, 19198, null, 19198],
        ["", "", "", "", 28.5, 2245.68, 19198, 0, 21472.18],
        ["", "", "", "ERP LED BALANCE", 28.5, 2245.68, 19198, 0, 21472.18],
      ],
    },
  ]);

  assert.equal(report.scopes.length, 2);
  const group = report.scopes.find((s) => s.scope === "group");
  const trading = report.scopes.find((s) => s.scope === "trading");
  assert.deepEqual(group, { scope: "group", year: 2026, vehicles: 2, months: 2, total: 6077.35 });
  assert.deepEqual(trading, { scope: "trading", year: 2026, vehicles: 2, months: 1, total: 21472.18 });

  const naRow = report.rows.find((r) => r.plateNo === "225599");
  assert.equal(naRow?.division, "");
  assert.equal(naRow?.fuel, 519.32);

  const allocRow = report.rows.find((r) => r.plateNo === "INSURANCE PREPAID ALLOCATION");
  assert.equal(allocRow?.scope, "trading");
  assert.equal(allocRow?.insurance, 19198);
});

test("parseFleetExpenses rejects workbooks with no matching fleet sheets", () => {
  assert.throws(() => parseFleetExpenses([{ name: "Sheet1", grid: [["A", "B"], [1, 2]] }]), /No fleet expense rows found/);
});
