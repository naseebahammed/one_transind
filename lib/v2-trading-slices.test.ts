import assert from "node:assert/strict";
import test from "node:test";
import type { SalesData } from "../app/v2/trading-distribution/_lib/types";
import {
  etagMatches,
  extractSalesCore,
  extractSalesCustomers,
  extractSalesItems,
  extractSalesReturns,
  extractSalesSalesmen,
  mergeOtherSlices,
  mergeSalesSlices,
  type ArAgeingData,
  type FleetOperationsData,
  type StockOperationsData,
} from "./v2-trading-slices.ts";

const SAMPLE_SALES: SalesData = {
  lastDate: "2026-12-03",
  drivers: ["DRIVER A"],
  k9: [[0, 0, 500, 2, 1, 0]],
  partial: [0],
  months: ["2026-12"],
  years: ["2026"],
  qtyMonths: [0],
  retMonths: [0],
  dims: {
    op: ["OT"],
    ch: ["SUP"],
    st: ["CASH"],
    it: ["SHELF"],
    brand: ["BRAND A"],
  },
  rgs: ["None", "Damaged", "Expired", "Other"],
  k1: [[0, 0, 0, 0, 0, 0, 0, 1000, 0, 700, 10, 0]],
  items: [["ITM-1", "Milk", 0, 0, "12x1L"]],
  k2: [[0, 0, 0, 1000, 0, 700, 10, 0]],
  custs: [["C-1", "Market One", "Group A", 0]],
  k3: [[0, 0, 0, 1000, 0, 700, 10, 0]],
  smen: [["SM-1", "Ali"]],
  k4: [[0, 0, 0, 1000, 0, 700, 10, 0, 1, 1]],
  k5: [[0, 0, 0, 1000, 0]],
  k5b: [[0, 0, 0, 1000, 0]],
  k7: [[0, 0, 0, 1000, 10, 0]],
  rdl: [["DMG | Damaged", 1]],
  k6: [[0, 0, 0, 0, -50, -1]],
  k8: [[0, 0, 0, -50, -1]],
};

test("sales slices extract cleanly and reassemble back to the full SalesData contract", () => {
  const core = extractSalesCore(SAMPLE_SALES);
  assert.equal("k2" in core, false, "core slice must exclude k2");
  assert.equal("k7" in core, false, "core slice must exclude k7");

  const coreOnly = mergeSalesSlices({
    core,
    items: null,
    customers: null,
    salesmen: null,
    returns: null,
  });
  assert.ok(coreOnly);
  assert.deepEqual(coreOnly.k1, SAMPLE_SALES.k1);
  assert.deepEqual(coreOnly.k9, SAMPLE_SALES.k9);
  assert.deepEqual(coreOnly.items, []);
  assert.deepEqual(coreOnly.k2, []);

  // Salesman slice alone must still expose item and customer lookup tables.
  const withSalesmenOnly = mergeSalesSlices({
    core,
    items: null,
    customers: null,
    salesmen: extractSalesSalesmen(SAMPLE_SALES),
    returns: null,
  });
  assert.ok(withSalesmenOnly);
  assert.deepEqual(withSalesmenOnly.items, SAMPLE_SALES.items);
  assert.deepEqual(withSalesmenOnly.custs, SAMPLE_SALES.custs);
  assert.deepEqual(withSalesmenOnly.k7, SAMPLE_SALES.k7);

  // Merging all five slices reproduces SAMPLE_SALES identically.
  const full = mergeSalesSlices({
    core,
    items: extractSalesItems(SAMPLE_SALES),
    customers: extractSalesCustomers(SAMPLE_SALES),
    salesmen: extractSalesSalesmen(SAMPLE_SALES),
    returns: extractSalesReturns(SAMPLE_SALES),
  });
  assert.deepEqual(full, SAMPLE_SALES);
  assert.equal(mergeSalesSlices({ core: null, items: null, customers: null, salesmen: null, returns: null }), null);
});

test("other slices merge independently without requiring AR to load Stock or Fleet", () => {
  assert.equal(mergeOtherSlices({ stock: null, fleet: null, ar: null }), null);

  const stock: StockOperationsData = {
    ageing: [{ date: "2026-12-01", source: "database", rows: [] }],
    stock: [["ITM-1", "Milk", "Brand A", "Food", "SHELF", "ITM-1", "Milk", 10, 0, 50, 1]],
    stockFile: "Live DB",
    stockDate: "2026-12-01",
    stockCover: "90d",
    sources: { stock: "database", ageing: "database" },
  };
  const fleet: FleetOperationsData = {
    fleet: [],
    fleetFile: "fleet.xlsx",
    fleetDate: "2026-11-30",
    fleetExpenses: { "12345": { total: 100, fuel: 60, maintenance: 40, amc: 0, insurance: 0, legal: 0 } },
    fleetExpensesYear: 2026,
    ttd: [[1, "12345", 101, "DRIVER A", "Isuzu", "Chiller", ""]],
    ttdFile: "ttd.xlsx",
    sources: { fleet: "hybrid", ttd: "hybrid" },
  };
  const ar: ArAgeingData = {
    ar: [],
    arFile: "Live ERP",
    arDate: "2026-12-05",
    sources: { ar: "database" },
  };

  const stockOnly = mergeOtherSlices({ stock, fleet: null, ar: null });
  assert.ok(stockOnly);
  assert.equal(stockOnly.stockDate, "2026-12-01");
  assert.deepEqual(stockOnly.ar, []);
  assert.equal(stockOnly.arDate, "");

  const combined = mergeOtherSlices({ stock, fleet, ar });
  assert.ok(combined);
  assert.equal(combined.stockDate, "2026-12-01");
  assert.equal(combined.arDate, "2026-12-05");
  assert.equal(combined.fleetExpensesYear, 2026);
  assert.deepEqual(combined.sources, {
    ar: "database",
    stock: "database",
    ageing: "database",
    fleet: "hybrid",
    ttd: "hybrid",
  });
});

test("etagMatches handles exact tags, weak tags, comma lists, and wildcards", () => {
  assert.equal(etagMatches('"abc123"', '"abc123"'), true);
  assert.equal(etagMatches('W/"abc123"', '"abc123"'), true);
  assert.equal(etagMatches('"other", W/"abc123", "third"', '"abc123"'), true);
  assert.equal(etagMatches("*", '"abc123"'), true);
  assert.equal(etagMatches('"different"', '"abc123"'), false);
  assert.equal(etagMatches(null, '"abc123"'), false);
});
