import assert from "node:assert/strict";
import test from "node:test";
import { parseSupplierAgeing } from "./supplier-ageing.ts";

const head = ["Account No", "Account Name", "1-30", "31-60", "61-90", "91-120", "121-180", "181-360", "Above 1yr", "Grand Total"];

test("supplier ageing: buckets are read by heading, #N/A counts as 0, the total is recomputed", () => {
  const { rows, errors } = parseSupplierAgeing([
    ["Company", "(All)"], [], head,
    ["S200502", " ARAB  CENTER ", -250, 0, "#N/A", null, 0, 0, 0, 999],
    ["S000000", "SALARY PAYABLE", 0, 581, -581, 17566, -6457, 13736, -24845, 0],
    ["Grand Total", "", 1, 1, 1, 1, 1, 1, 1, 7],
  ]);
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, "ARAB CENTER");
  assert.equal(rows[0].total, -250);
  assert.equal(rows[1].total, 0);
});

test("supplier ageing: a bad amount or duplicate account is reported, a missing header refuses the file", () => {
  const bad = parseSupplierAgeing([head, ["A1", "X", "abc", 0, 0, 0, 0, 0, 0], ["A2", "Y", 1, 0, 0, 0, 0, 0, 0], ["A2", "Y", 1, 0, 0, 0, 0, 0, 0]]);
  assert.equal(bad.rows.length, 1);
  assert.match(bad.errors[0], /not a number/);
  assert.match(bad.errors[1], /twice/);
  assert.match(parseSupplierAgeing([["x"]]).errors[0], /header row/);
});

test("supplier ageing summary: computes owed, advances, net payables, aged buckets and concentration", async () => {
  const { supplierAgeingSummary } = await import("./supplier-ageing.ts");
  const s = supplierAgeingSummary([
    { accountNo: "1", name: "Big Co", days1To30: -600, days31To60: -200, days61To90: 0, days91To120: 0, days121To180: 0, days181To360: 0, overOneYear: -200, total: -1000 },
    { accountNo: "2", name: "Small Co", days1To30: -100, days31To60: 0, days61To90: 0, days91To120: -100, days121To180: 0, days181To360: 0, overOneYear: 0, total: -200 },
    { accountNo: "3", name: "Advance Co", days1To30: 300, days31To60: 0, days61To90: 0, days91To120: 0, days121To180: 0, days181To360: 0, overOneYear: 0, total: 300 },
  ]);
  assert.equal(s.totalOwed, 1200);
  assert.equal(s.advances, 300);
  assert.equal(s.netPayables, 900);
  assert.equal(s.creditorCount, 2);
  assert.equal(s.advanceCount, 1);
  assert.equal(s.over90, 300);
  assert.equal(s.overOneYear, 200);
  assert.equal(s.overOneYearCount, 1);
  assert.equal(s.buckets.length, 7);
  assert.equal(s.buckets[0].amount, 700);
  assert.equal(s.buckets[6].amount, 200);
});
