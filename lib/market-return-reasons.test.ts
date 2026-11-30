import assert from "node:assert/strict";
import test from "node:test";
import { MARKET_RETURN_REASONS } from "./market-return-reasons.ts";

test("market returns count exactly the 7 reasons marked by the owner, no good-stock or near-expiry returns", () => {
  assert.equal(MARKET_RETURN_REASONS.length, 7);
  assert.equal(new Set(MARKET_RETURN_REASONS).size, 7);
  assert.ok(!MARKET_RETURN_REASONS.some((reason) => /GOOD STOCK|NEAR BY/.test(reason)));
});
