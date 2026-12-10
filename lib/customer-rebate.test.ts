import assert from "node:assert/strict";
import test from "node:test";
import { parseCustomerRebate } from "./customer-rebate.ts";

const top = [["", "", "", "Customerwise Sales - Rebate"], ["RUN_DATE", "(All)"], ["Period From.", "2026-11-01"], ["Period To.", "2026-11-30"], []];
const head = ["Accountant.", "Group.", "Dept Code.", "Sum of Sale Value.", "Sum of REBATE_VALUE", "Prog Rebate Value"];

test("customer rebate: reads the period and rows, skips subtotal and grand total lines", () => {
  const { periodFrom, periodTo, rows, errors } = parseCustomerRebate([
    ...top, head,
    ["NAYEEM", "FFC_", "201", 597924.46, 58696.49, 0],
    ["NAYEEM", "NBK_", "N01", 30018.32, 1500.94, 421.98],
    ["NAYEEM Total", null, null, 1, 1, 1],
    ["Grand Total", null, null, 2, 2, 2],
  ]);
  assert.deepEqual(errors, []);
  assert.equal(periodFrom, "2026-11-01");
  assert.equal(periodTo, "2026-11-30");
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], { accountant: "NAYEEM", group: "NBK_", deptCode: "N01", saleValue: 30018.32, rebateValue: 1500.94, progressiveRebateValue: 421.98 });
});

test("customer rebate: a blank accountant repeats the one above, bad numbers and duplicates are reported, a missing period refuses the file", () => {
  const { rows, errors } = parseCustomerRebate([...top, head, ["RAGESH", "A_", "201", 1, 1, 0], [null, "B_", "201", 2, "x", 0], [null, "A_", "201", 1, 1, 0]]);
  assert.equal(rows.length, 1);
  assert.match(errors[0], /not a number/);
  assert.match(errors[1], /RAGESH \/ A_ \/ 201 appears twice/);
  assert.match(parseCustomerRebate([head]).errors[0], /Period From/);
});
