import assert from "node:assert/strict";
import test from "node:test";
import { parseSalesExpense } from "./sales-expense.ts";

const customers = { name: "sales exp", grid: [["LEDGER_CODE", "(All)"], [], ["Sum of TRAN_AMT", "DOC_CODE"], ["ANALYSIS", "LF", "DS", "Grand Total"], ["AL BATAL", -9200, null, -9200], ["Grand Total", -9200, 0, -9200]] };
const ledgers = { name: "sales exp (2)", grid: [["LEDGER_CODE", "LF", "DS", "Grand Total"], ["CUSTOMER SOA", -48287.32, -5, -48292.32]] };

test("sales expense: both pivot sheets are read, blank cells and grand totals are dropped", () => {
  const { rows, errors } = parseSalesExpense([customers, ledgers]);
  assert.deepEqual(errors, []);
  assert.deepEqual(rows, [
    { breakdown: "customer", label: "AL BATAL", docCode: "LF", amount: -9200 },
    { breakdown: "ledger", label: "CUSTOMER SOA", docCode: "LF", amount: -48287.32 },
    { breakdown: "ledger", label: "CUSTOMER SOA", docCode: "DS", amount: -5 },
  ]);
});

test("sales expense: an unknown sheet, a bad amount or a duplicate label is reported", () => {
  assert.match(parseSalesExpense([{ name: "x", grid: [["Other", "LF", "Grand Total"]] }]).errors[0], /ANALYSIS or LEDGER_CODE/);
  assert.match(parseSalesExpense([{ name: "x", grid: [["a"]] }]).errors[0], /Grand Total/);
  const bad = parseSalesExpense([{ name: "s", grid: [["ANALYSIS", "LF", "Grand Total"], ["A", "oops", 0], ["B", 1, 1], ["B", 1, 1]] }]);
  assert.match(bad.errors[0], /not a number/);
  assert.match(bad.errors[1], /B appears twice/);
});
