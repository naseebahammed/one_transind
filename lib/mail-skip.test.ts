import assert from "node:assert/strict";
import test from "node:test";
import { fullyLoadedMessages, mailSkipReason } from "./mail-skip.ts";

const limit = 7 * 1024 * 1024;

test("spreadsheets are tried", () => {
  assert.equal(mailSkipReason("Bank Position as of 28-11-2026.xlsx", 2_500_000, limit), null);
  assert.equal(mailSkipReason("STOCK REPORT - 29-11-2026.xlsm", 1_000_000, limit), null);
});

test("images, extensionless files and oversize files are skipped", () => {
  assert.equal(mailSkipReason("image001.png", 16_000, limit), "image");
  assert.equal(mailSkipReason("AGEING REPORTS- 15-11-26", 290_000, limit), "not an .xlsx file");
  assert.match(mailSkipReason("ALBADIA DAILY SALES REPORT.xlsx", 10_778_566, limit) ?? "", /upload limit/);
});

test("the restaurant sales report is never loaded", () => {
  assert.match(mailSkipReason("Restaurant Sales Report Nov -2026.xlsx", 2_000_000, limit) ?? "", /never loaded/);
});

test("a mail is marked read only when every attachment was loaded", () => {
  assert.deepEqual(fullyLoadedMessages([
    { messageId: "a", loaded: true }, { messageId: "a", loaded: true },
    { messageId: "b", loaded: true }, { messageId: "b", loaded: false },
    { messageId: "c", loaded: false },
  ]), ["a"]);
});
