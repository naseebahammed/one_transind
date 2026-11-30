import assert from "node:assert/strict";
import test from "node:test";
import { hasMailImportToken } from "./mail-token.ts";

const token = "a".repeat(40);
const withHeader = (value: string | null) => ({ get: (name: string) => (name === "authorization" ? value : null) });

test("only the exact token is accepted", () => {
  assert.equal(hasMailImportToken(withHeader(`Bearer ${token}`), token), true);
  assert.equal(hasMailImportToken(withHeader(`Bearer ${token}x`), token), false);
  assert.equal(hasMailImportToken(withHeader(token), token), false);
  assert.equal(hasMailImportToken(withHeader(null), token), false);
});

test("a missing or short token in the environment turns the door off", () => {
  assert.equal(hasMailImportToken(withHeader("Bearer short"), "short"), false);
  assert.equal(hasMailImportToken(withHeader("Bearer "), ""), false);
  assert.equal(hasMailImportToken(withHeader(`Bearer ${token}`), undefined), false);
});
