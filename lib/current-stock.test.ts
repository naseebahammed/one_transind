import assert from "node:assert/strict";
import test from "node:test";
import { NO_STOCK_FILTER, filterOptions, filterStock, groupByItem, groupByLocation, summarize, type StockLine } from "./current-stock.ts";

const line = (overrides: Partial<StockLine>): StockLine => ({
  brand: "ALBATAL", parentItemCode: "P1", parentItemDescription: "CHIPS", itemCode: "I1", itemDescription: "CHIPS 20G", itemType: "FG",
  locationCode: "L1", locationName: "Main Store", departmentCode: "D1", balanceQuantity: 10, ...overrides,
});

const lines = [
  line({}),
  line({ locationCode: "L2", locationName: "Van 7", balanceQuantity: 5 }),
  line({ itemCode: "I2", itemDescription: "BISCUIT", brand: "OTHER", balanceQuantity: -3 }),
  line({ itemCode: "I3", itemDescription: "EMPTY", balanceQuantity: 0 }),
];

test("groupByItem: sums over locations, counts only non-zero locations, biggest first", () => {
  const items = groupByItem(lines);
  assert.deepEqual(items.map((item) => [item.itemCode, item.quantity, item.locations]), [["I1", 15, 2], ["I3", 0, 0], ["I2", -3, 1]]);
});

test("groupByLocation: sums per location and counts distinct items with a non-zero balance", () => {
  const locations = groupByLocation(lines);
  assert.deepEqual(locations, [
    { locationCode: "L1", locationName: "Main Store", quantity: 7, items: 2 },
    { locationCode: "L2", locationName: "Van 7", quantity: 5, items: 1 },
  ]);
});

test("filterStock: empty filter keeps everything, filters combine", () => {
  assert.equal(filterStock(lines, NO_STOCK_FILTER).length, 4);
  assert.equal(filterStock(lines, { ...NO_STOCK_FILTER, brand: "OTHER" }).length, 1);
  assert.equal(filterStock(lines, { ...NO_STOCK_FILTER, brand: "ALBATAL", locationCode: "L2" }).length, 1);
  assert.equal(filterStock(lines, { ...NO_STOCK_FILTER, brand: "OTHER", locationCode: "L2" }).length, 0);
});

test("filterOptions: distinct sorted values, blanks left out", () => {
  const options = filterOptions([...lines, line({ brand: "", departmentCode: "" })]);
  assert.deepEqual(options.brands, ["ALBATAL", "OTHER"]);
  assert.deepEqual(options.departments, ["D1"]);
  assert.deepEqual(options.locations, [{ code: "L1", name: "Main Store" }, { code: "L2", name: "Van 7" }]);
});

test("summarize: units, items with stock, locations and negative items", () => {
  const items = groupByItem(lines);
  assert.deepEqual(summarize(items, groupByLocation(lines)), { units: 12, itemsWithStock: 1, locations: 2, negativeItems: 1 });
});

test("empty input gives empty results, not a crash", () => {
  assert.deepEqual(summarize(groupByItem([]), groupByLocation([])), { units: 0, itemsWithStock: 0, locations: 0, negativeItems: 0 });
});
