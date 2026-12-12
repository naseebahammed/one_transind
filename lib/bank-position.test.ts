import assert from "node:assert/strict";
import test from "node:test";
import { parseBankPosition, pickBankPositionSheet } from "./bank-position.ts";

const head = ["FACILITY", "LIMIT IN K", "Interest Rate % ", "USED / BALANCE", "Available Balance"];
const grid = [
  [null], ["BANK POSITION AS OF ", null, null, 46351],
  ["DOHA BANK"], ["TRANSIND FOOD - A/c 268555"], head,
  ["OVER DRAFT A/C", 23500000, 0.0375, -20255327.23, 3244672.77],
  ["TERM LOANS A/C", 0, 0.0375, 0, 0], // nothing on it: not kept
  ["TOTAL ===>>>", 1, null, -20255327.23, 3244672.77],
  [], ["DOHA BANK CHAMPION CLEANERS - A/C 346783"], head, ["CURRENT A/C", 0, null, 50835.3, null], ["TOTAL ===>>>", null, null, 50835.3],
  [], ["CHAMPION CLEANERS -A/C 346783"], head, ["CURRENT A/C", 0, null, 50835.3, 50835.3], ["TOTAL ===>>>", null, null, 50835.3], // the same account pasted again
  [], ["DOHA BANK TOTAL"], head, ["OVER DRAFT A/C", 1, 0.035, -9, 9], ["TOTAL ===>>>", 1, null, -9, 9], // roll-up of the above
  [], ["Commercial Bank in Qatar (CBQ)"], ["CBQ-TRANSIND QA05CBQA000000004010049774001"], head,
  ["OVER DRAFT A/C", 20000000, 0.06, -19707715.2, 292284.8],
  ["CBQ-TOP CLEAN 4570561903001"], ["CURRENT A/C", 0, null, 150505, 150505], ["TOTAL ===>>>", 1, null, 1, 1],
  [], ["OTHER ACCOUNT"], head, ["PAVATI CURRENT", 0, 409909.032, 89102.61, 89102.61], ["Transind Total", null, null, 0, -5], ["TOTAL ===>>>", 0, null, 1, 1],
];

test("bank position: accounts are read per bank, zero facilities, roll-ups and repeated accounts are left out", () => {
  const { asOf, rows, errors } = parseBankPosition(grid);
  assert.deepEqual(errors, []);
  assert.equal(asOf, "2026-11-25");
  assert.deepEqual(rows.map((r) => [r.bank, r.facility, r.used]), [
    ["Doha Bank", "OVER DRAFT A/C", -20255327.23], ["Doha Bank", "CURRENT A/C", 50835.3],
    ["CBQ", "OVER DRAFT A/C", -19707715.2], ["CBQ", "CURRENT A/C", 150505], ["Other", "PAVATI CURRENT", 89102.61],
  ]);
  assert.equal(rows[2].account.startsWith("CBQ-TRANSIND"), true);
  assert.equal(rows[3].account, "CBQ-TOP CLEAN 4570561903001");
  assert.equal(rows[4].rate, null); // 409909.032 is not a rate
});

test("bank position: a sheet without a dated heading is refused, and the latest dated sheet is chosen", () => {
  assert.match(parseBankPosition([["BANK POSITION AS OF 16-09-2015"], head]).errors[0], /AS OF/);
  const picked = pickBankPositionSheet([{ name: "old", grid: [["BANK POSITION AS OF 16-09-2015"]] }, { name: "new", grid }]);
  assert.equal(picked?.sheet.name, "new");
});

test("bank position: guarantees and letters of credit are told apart from borrowing and cash", async () => {
  const { bankPositionKind } = await import("./bank-position.ts");
  const kind = (facility: string, used: number) => bankPositionKind({ facility, used });
  assert.equal(kind("LG/TENDER/PERFORMANCE BOND", -70000), "guarantee");
  assert.equal(kind("L/C", -2219136.11), "guarantee");
  assert.equal(kind("L/G", -20570326.21), "guarantee");
  assert.equal(kind("DCF A/C ", -65077757.74), "borrowing");
  assert.equal(kind("OVER DRAFT A/C", -1), "borrowing");
  assert.equal(kind("CURRENT A/C", 50), "cash");
});

test("bank position: the Bank-Wise layout is read per bank, with totals and empty facilities left out", () => {
  const bankWise = [
    [null], [null, "Bank Position (Bank-Wise) Report as of ", null, null, null, null, null, null, null, null, 46367],
    [null, "Type of Facility", "Doha Bank", null, null, "HSBC Bank", null, null, "Others", null, "TOTAL LIMIT"],
    [null, null, "Limit", "Used (Balance)", "Rate", "Limit", "Used (Balance)", "Rate", "Used (Balance)", "Rate"],
    [null, "Current A/C", 0, 912310, null, null, 10074.28, null, 0, 0, 0],
    [null, "Overdraft A/C", 29500000, -25475343.44, 0.0385, null, null, null, 0, 0, 29500000],
    [null, "Fixed Deposit", 0, 0, 0.0235, null, null, null, 0, 0, 0], // nothing on it: not kept
    [null, "Total per Bank w/o LG", 1, 1, null, null, 1],
    [null, "L/G", 56000000, -26933950, 0.0035],
    [],
    [null, "Total per Bank", 1, 1],
  ];
  const { asOf, rows, errors } = parseBankPosition(bankWise);
  assert.deepEqual(errors, []);
  assert.equal(asOf, "2026-12-11");
  assert.deepEqual(rows.map((r) => [r.bank, r.facility, r.used]), [
    ["Doha Bank", "Current A/C", 912310], ["HSBC", "Current A/C", 10074.28],
    ["Doha Bank", "Overdraft A/C", -25475343.44], ["Doha Bank", "L/G", -26933950],
  ]);
  assert.equal(pickBankPositionSheet([{ grid: bankWise }])?.asOf, "2026-12-11");
});

test("bank position trend: totals per date, oldest first, with borrowing per bank", async () => {
  const { bankPositionTrend } = await import("./bank-position.ts");
  const t = bankPositionTrend([
    { asOf: "2026-12-09", bank: "QNB", facility: "Overdraft A/C", used: -50 },
    { asOf: "2026-12-06", bank: "Doha Bank", facility: "Current A/C", used: 10 },
    { asOf: "2026-12-06", bank: "Doha Bank", facility: "Overdraft A/C", used: -100 },
    { asOf: "2026-12-06", bank: "Doha Bank", facility: "L/G", used: -7 },
  ]);
  assert.deepEqual(t.dates, ["2026-12-06", "2026-12-09"]);
  assert.deepEqual([t.cash, t.borrowing, t.netDebt, t.guarantees], [[10, 0], [100, 50], [90, 50], [7, 0]]);
  assert.deepEqual(t.borrowingByBank, [{ bank: "QNB", values: [0, 50] }, { bank: "Doha Bank", values: [100, 0] }]);
});

test("bank position summary: computes net debt, derived headroom, utilization, WACD and alerts", async () => {
  const { bankPositionSummary, highUtilizationAlerts, facilityAvailable } = await import("./bank-position.ts");
  const sample = [
    { bank: "Doha Bank", account: "A1", facility: "Overdraft A/C", creditLimit: 1000, rate: 0.05, used: -860, available: null },
    { bank: "CBQ", account: "A2", facility: "Overdraft A/C", creditLimit: 1000, rate: 0.06, used: -950, available: 50 },
    { bank: "Doha Bank", account: "A3", facility: "Current A/C", creditLimit: null, rate: null, used: 310, available: null },
    { bank: "Doha Bank", account: "A4", facility: "L/G", creditLimit: 500, rate: 0.005, used: -200, available: null },
  ];
  assert.equal(facilityAvailable(sample[0]), 140);
  const s = bankPositionSummary(sample);
  assert.equal(s.cash, 310);
  assert.equal(s.borrowing, 1810);
  assert.equal(s.netDebt, 1500);
  assert.equal(s.guarantees, 200);
  assert.equal(s.borrowingLimit, 2000);
  assert.equal(s.availableRoom, 190);
  assert.equal(Number(s.utilizationPct?.toFixed(1)), 90.5);
  assert.equal(s.annualInterest, 100);
  assert.equal(Number(s.wacd?.toFixed(2)), 5.52);

  const alerts = highUtilizationAlerts(sample);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].bank, "CBQ");
  assert.equal(alerts[0].severity, "bad");
  assert.equal(alerts[1].bank, "Doha Bank");
  assert.equal(alerts[1].severity, "warn");
});
