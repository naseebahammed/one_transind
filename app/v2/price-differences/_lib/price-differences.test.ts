import assert from "node:assert/strict";
import test from "node:test";
import { groupByProduct, toRow, totals, type PriceDifferenceLine } from "./price-differences.ts";

const line = (overrides: Partial<PriceDifferenceLine>): PriceDifferenceLine => ({
  issueId: "1", status: "open", reportedAt: "2026-12-01T12:37:00Z", salesOrderNumber: "2612003435862",
  productCode: "CHIPS-1", productName: "ALBATAL POTATO CHIPS", customerName: "MONOPRIX", customerCode: "C100", lpoNumber: "LPO-1",
  quantity: 50, customerPrice: 2.4, ourPrice: 3.15, ...overrides,
});

test("toRow: difference is customer price minus our price, impact is its size times quantity", () => {
  const row = toRow(line({}));
  assert.equal(row?.difference, -0.75);
  assert.equal(row?.impact, 37.5);
});

test("toRow: a line without both prices has no row", () => {
  assert.equal(toRow(line({ ourPrice: null })), null);
  assert.equal(toRow(line({ customerPrice: null })), null);
});

test("groupByProduct: one group per product, customers counted once, biggest impact first", () => {
  const groups = groupByProduct([
    line({ issueId: "1", customerCode: "C100" }),
    line({ issueId: "2", customerCode: "C100", lpoNumber: "LPO-2", customerPrice: 4.8, ourPrice: 6.3 }),
    line({ issueId: "3", customerCode: "C200", productCode: "BISCUIT-9", productName: "BISCUIT", quantity: 1 }),
  ]);
  assert.deepEqual(groups.map((group) => group.productCode), ["CHIPS-1", "BISCUIT-9"]);
  assert.equal(groups[0].rows.length, 2);
  assert.equal(groups[0].customers, 1);
  assert.equal(groups[0].impact, 112.5);
  assert.equal(groups[0].rows[0].lpoNumber, "LPO-2"); // 1.50 x 50 = 75 beats 0.75 x 50
});

test("groupByProduct: search matches the LPO number and customer code, ignoring case", () => {
  const lines = [line({ lpoNumber: "LPO-77", issueId: "1" }), line({ lpoNumber: "LPO-88", issueId: "2" })];
  assert.equal(groupByProduct(lines, "lpo-77")[0].rows.length, 1);
  assert.equal(groupByProduct(lines, "c100")[0].rows.length, 2);
  assert.equal(groupByProduct(lines, "nothing").length, 0);
});

test("totals: counts products, lines, customers and QAR impact", () => {
  const result = totals(groupByProduct([line({ customerCode: "C100" }), line({ issueId: "2", customerCode: "C200" })]));
  assert.deepEqual(result, { products: 1, lines: 2, customers: 2, impact: 75 });
});
