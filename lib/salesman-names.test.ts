import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { salesmanByName } from "./salesman-names.ts";

test("salesmanByName gives one row per name, an active salesman first", () => {
  const sql = salesmanByName("code, manager");
  assert.match(sql, /DISTINCT ON \(upper\(trim\(name\)\)\)/);
  assert.match(sql, /ORDER BY upper\(trim\(name\)\), \(upper\(status\) = 'ACTIVE'\) DESC, code/);
  assert.match(sql, /AS name_key, code, manager FROM app\.salesmen/);
});

test("the queries that join sales to salesmen by name use it, so a repeated name cannot repeat a sale", () => {
  for (const file of ["sales-indicators.ts", "manager-tracking.ts"]) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
    assert.match(source, /salesmanByName\(/, file);
    assert.doesNotMatch(source, /JOIN app\.salesmen \w+ ON [^\n]*name/i, `${file} joins app.salesmen on a name directly`);
  }
});
