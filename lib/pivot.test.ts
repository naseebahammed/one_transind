import assert from "node:assert/strict";
import test from "node:test";
import { buildPivot } from "./pivot.ts";

const rows = [
  { who: "A", code: "LF", amount: -10.1 },
  { who: "A", code: "DS", amount: -0.2 },
  { who: "A", code: "LF", amount: -0.2 },
  { who: "B", code: "DS", amount: -500 },
];

test("pivot: sums per row and column, sorts by biggest absolute total, adds totals", () => {
  const p = buildPivot(rows, (r) => r.who, (r) => r.code, (r) => r.amount);
  assert.deepEqual(p.columns, ["DS", "LF"]);
  assert.deepEqual(p.lines.map((l) => l.label), ["B", "A"]);
  assert.deepEqual(p.lines[1].cells, [-0.2, -10.3]); // -10.1 + -0.2 stays exact
  assert.deepEqual(p.totals, [-500.2, -10.3]);
  assert.equal(p.grandTotal, -510.5);
});

test("pivot: an explicit column order is kept and a missing cell is 0", () => {
  const p = buildPivot(rows, (r) => r.who, (r) => r.code, (r) => r.amount, ["LF", "DS"]);
  assert.deepEqual(p.columns, ["LF", "DS"]);
  assert.deepEqual(p.lines[0].cells, [0, -500]);
});
