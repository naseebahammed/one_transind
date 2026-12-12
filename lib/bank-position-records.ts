import { cacheLife, cacheTag } from "next/cache";
import { q } from "@/lib/db";
import type { BankPositionHistoryRow, BankPositionRow } from "@/lib/bank-position";

export const BANK_POSITION_CACHE_TAG = "bank-position";

/** Replaces every row of the report date, so loading the same position again does not double-count. */
export async function saveBankPosition(asOf: string, rows: BankPositionRow[]) {
  if (!rows.length) return 0;
  await q(
    // One statement, so it is all-or-nothing. Lines past the new count are deleted and the rest are overwritten in place: deleting every row and inserting again in the same statement collides on the (as_of, line) key.
    `WITH gone AS (DELETE FROM app.bank_position WHERE as_of = $1::date AND line > $10::int)
     INSERT INTO app.bank_position(as_of, line, bank, account, facility, credit_limit, rate, used, available)
     SELECT $1::date, * FROM unnest($2::int[], $3::text[], $4::text[], $5::text[], $6::numeric[], $7::numeric[], $8::numeric[], $9::numeric[])
     ON CONFLICT (as_of, line) DO UPDATE SET bank = EXCLUDED.bank, account = EXCLUDED.account, facility = EXCLUDED.facility,
       credit_limit = EXCLUDED.credit_limit, rate = EXCLUDED.rate, used = EXCLUDED.used, available = EXCLUDED.available`,
    [asOf, rows.map((_, i) => i + 1), rows.map((r) => r.bank), rows.map((r) => r.account), rows.map((r) => r.facility), rows.map((r) => r.creditLimit), rows.map((r) => r.rate), rows.map((r) => r.used), rows.map((r) => r.available), rows.length],
  );
  return rows.length;
}

/** The most recent report date and its rows in sheet order (empty when nothing was loaded). */
export async function latestBankPosition(): Promise<{ asOf: string | null; rows: BankPositionRow[] }> {
  "use cache";
  cacheTag(BANK_POSITION_CACHE_TAG);
  cacheLife("hours");
  const rows = await q<BankPositionRow & { asOf: string }>(
    `SELECT as_of::text AS "asOf", bank, account, facility, credit_limit::float8 AS "creditLimit", rate::float8 AS rate, used::float8 AS used, available::float8 AS available
     FROM app.bank_position WHERE as_of = (SELECT max(as_of) FROM app.bank_position) ORDER BY line`,
  );
  return { asOf: rows[0]?.asOf ?? null, rows };
}

/** Every facility row of the last 30 report dates, for the trend charts. */
export async function bankPositionHistory(): Promise<BankPositionHistoryRow[]> {
  "use cache";
  cacheTag(BANK_POSITION_CACHE_TAG);
  cacheLife("hours");
  return q<BankPositionHistoryRow>(
    `SELECT as_of::text AS "asOf", bank, facility, used::float8 AS used FROM app.bank_position
     WHERE as_of IN (SELECT DISTINCT as_of FROM app.bank_position ORDER BY as_of DESC LIMIT 30) ORDER BY as_of`,
  );
}
