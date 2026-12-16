import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTradingMonths } from "./trading-pnl.ts";

const snapshot = { budget: [{ costOfGoods: 0, grossProfit: 500, otherIncome: 90 }], cocaCola: [7] };
const figures = [
  { month: 1, main: "6000 - SALES ACCOUNT", line: "6010 - SALES - CREDIT", value: 800 },
  { month: 1, main: "6000 - SALES ACCOUNT", line: "6020 - SALES - CASH", value: 200 },
  { month: 1, main: "6100 - OTHER INCOME", line: "6105 - OTHER INCOME", value: 60 },
  { month: 1, main: "6100 - OTHER INCOME", line: "6108 - OTHER INCOME FROM FOC", value: 30 },
  { month: 1, main: "6500 - COST OF GOODS SOLD", line: "6510 - COGS - CREDIT SALES", value: -700 },
  { month: 1, main: "7000 - STAFF COST", line: "7010 - SALARIES", value: -100 },
  { month: 2, main: "6000 - SALES ACCOUNT", line: "6010 - SALES - CREDIT", value: 50 },
];

test("builds a month from ledger rows and leaves out months without figures", () => {
  const months = buildTradingMonths(figures, new Map([[1, 1100]]), snapshot);
  assert.deepEqual(months.map((m) => m.month), ["Jan", "Feb"]);
  const [jan, feb] = months;
  assert.equal(jan.sales, 1000);
  assert.equal(jan.costOfGoods, 700);
  assert.equal(jan.grossProfit, 300);
  assert.equal(jan.otherIncome, 90);
  assert.equal(jan.netProfit, 290); // 1000 + 90 - 700 - 100
  assert.equal(jan.credit, 800);
  assert.equal(jan.cash, 200);
  assert.equal(jan.creditNotes, 60);
  assert.equal(jan.freeOfCharge, 30);
  assert.equal(jan.salesBudget, 1100);
  assert.equal(jan.grossProfitBudget, 500);
  assert.equal(feb.salesBudget, null); // no plan row
  assert.equal(feb.grossProfitBudget, null); // snapshot has no February
  assert.equal(feb.cocaCola, null);
});
