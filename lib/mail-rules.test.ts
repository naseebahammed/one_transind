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

test("each daily sales deposit book goes to exactly one branch rule", () => {
  const names = (file: string) => rulesFor(file, "naseeb@transindgroup.com").map((rule) => rule.name);
  assert.deepEqual(names("04 Mr Shawarma Bin Omran l Daily Sales Deposit NOVEMBER 2026.xlsx"), ["Deposit: Mr. Shawarma Bin Omran"]);
  assert.deepEqual(names("06 Mr Shawarma l Daily Sales Deposit NOV 2026.xlsx"), ["Deposit: Mr. Shawarma Westbay"]);
  assert.deepEqual(names("06 Mr Shawarma Musherib l  Daily Sales Deposit nov 2026.xlsx"), ["Deposit: Mr. Shawarma Musherib"]);
  assert.deepEqual(names("07 Burgerstop Musherib l Daily Sales Deposit NOV 2026.xlsx"), ["Deposit: Burger Stop Musherib"]);
});

test("a Westbay mail titled MS QATAR SPORTS CLUB DAILY SALES REPORT loads its .xlsx whatever the file is called, never the POS .xls files", () => {
  const subject = "MS QATAR SPORTS CLUB DAILY SALES REPORT";
  assert.deepEqual(rulesFor("Mr Shawarma Qatar Sports Club Dec 2026.xlsx", "naseeb@transindgroup.com", subject).map((r) => r.name), ["Deposit: Mr. Shawarma Westbay"]);
  assert.deepEqual(rulesFor("MS QSC SALES REPORT DEC 13.xls", "naseeb@transindgroup.com", subject), []);
});

test("the Gharafa, Abu Hamour and Burger Stop Gharafa deposit books are not mistaken for Westbay", () => {
  const names = (file: string) => rulesFor(file, "naseeb@transindgroup.com").map((rule) => rule.name);
  assert.deepEqual(names("05 MSG New Mr Shawarma l Daily Sales Deposit November 2026.xlsx"), ["Deposit: Mr. Shawarma Gharafa"]);
  assert.deepEqual(names("05 MS ABU HAMOUR l Daily Sales Deposit 2026.xlsx"), ["Deposit: Mr. Shawarma Abu Hamour"]);
  assert.deepEqual(names("05 MSG BURGER STOP l Daily Sales Deposit November 2026.xlsx"), ["Deposit: Burger Stop Gharafa"]);
});

test("the Dukan monthly sales file is loaded only from Naseeb and only when it names Dukan", () => {
  assert.deepEqual(rulesFor("DUKAN-TOTAL.xlsx", "naseeb@transindgroup.com").map((r) => r.type), ["dukan"]);
  assert.deepEqual(rulesFor("DUKAN-TOTAL.xlsx", "someone@example.com"), []);
});

test("the Dukan Food total book (.xls) is mapped, its summary copy is not", () => {
  const names = (file: string) => rulesFor(file, "naseeb@transindgroup.com").map((rule) => rule.name);
  assert.deepEqual(names("DUKAN-TOTAL-NOV-2026.xls"), ["Dukan Food deposit"]);
  assert.deepEqual(names("DUKHAN-TOTAL-NOV-2026.XLS"), ["Dukan Food deposit"]);
  assert.deepEqual(names("DUKAN-TEST -SUMMARY-NOV-2026.xls"), []);
});

test("top perfume monthly sales is loaded only from naseeb or mohammed, not unnik", () => {
  assert.deepEqual(rulesFor("TOP PERFUMES SALES NOV2026.xlsx", "naseeb@transindgroup.com").map((r) => r.name), ["Top Perfume monthly sales"]);
  assert.deepEqual(rulesFor("TOP PERFUMES SALES NOV2026.xlsx", "mohammed@transindgroup.com").map((r) => r.name), ["Top Perfume monthly sales"]);
  assert.deepEqual(rulesFor("Top Perfume Daily Sales Report Nov -2026.xlsx", "unnik@transindgroup.com"), []);
});

test("the Top Perfumes branch mailbox (tpwakra) is accepted as sender", () => {
  assert.deepEqual(rulesFor("TOP PERFUMES SALES  DEC2026.xlsx", "tpwakra@transindgroup.com").map((r) => r.name), ["Top Perfume monthly sales"]);
});

test("top perfume is also found by the mail subject when the file name does not say it", () => {
  const names = (file: string, sender: string, subject: string) => rulesFor(file, sender, subject).map((rule) => rule.name);
  assert.deepEqual(names("Sales 30-11-2026.xlsx", "naseeb@transindgroup.com", "FW: TOP PERFUME DAILY SALES"), ["Top Perfume monthly sales"]);
  assert.deepEqual(names("Sales 30-11-2026.pdf", "naseeb@transindgroup.com", "FW: TOP PERFUME DAILY SALES"), []);
  assert.deepEqual(names("Sales 30-11-2026.xlsx", "unnik@transindgroup.com", "FW: TOP PERFUME DAILY SALES"), []);
  assert.deepEqual(names("Sales 30-11-2026.xlsx", "naseeb@transindgroup.com", "Weekly note"), []);
});

test("Pavati's daily PDF is mapped, other PDFs are not", () => {
  const names = (file: string, sender: string) => rulesFor(file, sender).map((rule) => rule.name);
  assert.deepEqual(names("SALES FOR 29TH NOVEMBER 2026.pdf", "pavati@transindgroup.com"), ["Pavati daily PDF"]);
  assert.deepEqual(names("SALES FOR 29TH NOVEMBER 2026.pdf", "someone@transindgroup.com"), []);
});

test("Fleet expense report is mapped only from unnik", () => {
  const names = (file: string, sender: string) => rulesFor(file, sender).map((rule) => rule.name);
  assert.deepEqual(names("Vehicle Expense report.xlsx", "unnik@transindgroup.com"), ["Fleet expense report"]);
  assert.deepEqual(names("Fleet Expense Report 2026.xlsx", "unnik@transindgroup.com"), ["Fleet expense report"]);
  assert.deepEqual(names("Vehicle Expense report.xlsx", "someone@transindgroup.com"), []);
});
