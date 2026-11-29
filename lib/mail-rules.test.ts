import assert from "node:assert/strict";
import test from "node:test";
import { pickCompany, rulesFor, MAIL_RULES } from "./mail-rules.ts";

test("each mailed report finds its rule", () => {
  assert.deepEqual(rulesFor("LONG & SHORT STAY  REPORT 28 November 2026.xlsx", "finance@onetwentyresidence.com.qa").map((r) => r.name), ["120 Al Sadd daily sales"]);
  assert.deepEqual(rulesFor("LONG  SHORT STAY SALES  REPORT 28-NOVEMBER  2026.xlsx", "finance@almanzilsuites.com.qa").map((r) => r.name), ["Al Manzil daily sales"]);
  assert.deepEqual(rulesFor("1 BHK &  2BHK SALES REPORT 28-November-2026.xlsx", "finance@onetwentyresidence.com.qa").map((r) => r.name), ["120 Al Sadd unit types"]);
  assert.deepEqual(rulesFor("NOVEMBER 2026.xlsx", "ansil@transindgroup.com").map((r) => r.name), ["Tenancy and occupancy"]);
});

test("the stock report is loaded as stock and as item reference data", () => {
  assert.deepEqual(rulesFor("STOCK REPORT - 29-11-2026.xlsm", "shafi@transindgroup.com").map((r) => r.name), ["Stock report", "Item reference data"]);
});

test("the group daily sales report and the restaurant report have no rule", () => {
  assert.deepEqual(rulesFor("Transind Group Daily Sales Report Nov-2026.xlsx", "unnik@transindgroup.com"), []);
  assert.deepEqual(rulesFor("Restaurant Sales Report Nov -2026.xlsx", "unnik@transindgroup.com"), []);
});

test("a hotel report from the wrong sender is not loaded", () => {
  assert.deepEqual(rulesFor("LONG & SHORT STAY REPORT.xlsx", "someone@example.com"), []);
});

test("a company is picked only when exactly one matches", () => {
  const rule = MAIL_RULES[2];
  assert.deepEqual(pickCompany(rule, [{ id: 7, name: "Al Manzil Residence & Suites" }, { id: 9, name: "Balasem Gardens 1" }]), { company: { id: 7, name: "Al Manzil Residence & Suites" } });
  assert.ok("error" in pickCompany(rule, [{ id: 9, name: "Balasem Gardens 1" }]));
  assert.ok("error" in pickCompany(rule, [{ id: 7, name: "Al Manzil A" }, { id: 8, name: "Al Manzil B" }]));
});

test("the sales team reports find their rules", () => {
  assert.deepEqual(rulesFor("1. Brand Wise Nov 2026.xlsx", "hishi@transindgroup.com").map((r) => r.name), ["Brand wise sales"]);
  assert.deepEqual(rulesFor("2. Manager Report Nov 2026.xlsx", "hishi@transindgroup.com").map((r) => r.name), ["Manager report"]);
  assert.deepEqual(rulesFor("4.Nov  2026- Manger Target tracking.xlsx", "hishi@transindgroup.com").map((r) => r.name), ["Manager target tracking"]);
});
