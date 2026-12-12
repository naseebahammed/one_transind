// Reads the Supplier Ageing Report (a pivot export): one row per supplier account, amounts split into age buckets. Amounts in QAR.
// Pure (no database) so `node --test` can load it. Sign is kept as the ERP gives it; the sheet's Grand Total column is ignored and recomputed, so a stale pivot total cannot load.
import { roundMoney, sumMoney } from "./money.ts";

export type SupplierAgeing = {
  accountNo: string;
  name: string;
  days1To30: number;
  days31To60: number;
  days61To90: number;
  days91To120: number;
  days121To180: number;
  days181To360: number;
  overOneYear: number;
  total: number;
};

const BUCKETS = ["1-30", "31-60", "61-90", "91-120", "121-180", "181-360", "above 1yr"] as const;
const FIELDS = ["days1To30", "days31To60", "days61To90", "days91To120", "days121To180", "days181To360", "overOneYear"] as const;

const cellText = (c: unknown) => String(c ?? "").replace(/\s+/g, " ").trim();

/** A number cell, or 0 when blank or an Excel error such as #N/A (the pivot prints those for empty accounts). Any other text refuses the file. */
function amount(c: unknown, where: string): number {
  if (typeof c === "number") return roundMoney(c);
  const t = cellText(c);
  if (!t || t.startsWith("#")) return 0;
  const parsed = Number(t.replace(/,/g, ""));
  if (!Number.isFinite(parsed)) throw new Error(`${where}: "${t}" is not a number.`);
  return roundMoney(parsed);
}

export function parseSupplierAgeing(grid: unknown[][]): { rows: SupplierAgeing[]; errors: string[] } {
  const head = grid.findIndex((r) => cellText(r[0]).toLowerCase() === "account no" && cellText(r[1]).toLowerCase() === "account name");
  if (head < 0) return { rows: [], errors: ["No 'Account No' / 'Account Name' header row found."] };
  const columns = BUCKETS.map((b) => grid[head].findIndex((c) => cellText(c).toLowerCase() === b));
  const missing = BUCKETS.filter((_, i) => columns[i] < 0);
  if (missing.length) return { rows: [], errors: [`Missing age columns: ${missing.join(", ")}.`] };

  const rows: SupplierAgeing[] = [], errors: string[] = [], seen = new Set<string>();
  for (let i = head + 1; i < grid.length; i++) {
    const accountNo = cellText(grid[i][0]);
    if (!accountNo || /^grand total$/i.test(accountNo)) continue;
    try {
      if (seen.has(accountNo)) throw new Error(`Row ${i + 1}: account ${accountNo} appears twice.`);
      seen.add(accountNo);
      const values = columns.map((col, n) => amount(grid[i][col], `Row ${i + 1} (${BUCKETS[n]})`));
      const row = { accountNo, name: cellText(grid[i][1]) } as SupplierAgeing;
      FIELDS.forEach((field, n) => { row[field] = values[n]; });
      row.total = sumMoney(values);
      rows.push(row);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return { rows, errors };
}

export type SupplierAgeingBucketSummary = {
  key: (typeof FIELDS)[number];
  label: string;
  amount: number;
  sharePct: number;
  severity: "normal" | "warn" | "bad";
  filterKey: "all" | "over90" | "over180" | "over1yr";
};

export type SupplierAgeingSummary = {
  totalOwed: number;
  advances: number;
  netPayables: number;
  creditorCount: number;
  advanceCount: number;
  over90: number;
  over180: number;
  overOneYear: number;
  overOneYearCount: number;
  over90Pct: number;
  overOneYearPct: number;
  top5SharePct: number;
  buckets: SupplierAgeingBucketSummary[];
};

const BUCKET_META: {
  key: (typeof FIELDS)[number];
  label: string;
  severity: "normal" | "warn" | "bad";
  filterKey: "all" | "over90" | "over180" | "over1yr";
}[] = [
  { key: "days1To30", label: "1–30 days", severity: "normal", filterKey: "all" },
  { key: "days31To60", label: "31–60 days", severity: "normal", filterKey: "all" },
  { key: "days61To90", label: "61–90 days", severity: "warn", filterKey: "all" },
  { key: "days91To120", label: "91–120 days", severity: "warn", filterKey: "over90" },
  { key: "days121To180", label: "121–180 days", severity: "warn", filterKey: "over90" },
  { key: "days181To360", label: "181–360 days", severity: "bad", filterKey: "over180" },
  { key: "overOneYear", label: "Above 1 year", severity: "bad", filterKey: "over1yr" },
];

/** CFO summary rollup for Supplier Ageing: owed amounts are returned positive; advances (positive ERP totals) are tracked separately. */
export function supplierAgeingSummary(rows: SupplierAgeing[]): SupplierAgeingSummary {
  const creditors = rows.filter((r) => r.total < 0).sort((a, b) => a.total - b.total);
  const advanceRows = rows.filter((r) => r.total > 0);
  const totalOwed = roundMoney(creditors.reduce((s, r) => s - r.total, 0));
  const advances = roundMoney(advanceRows.reduce((s, r) => s + r.total, 0));
  const netPayables = roundMoney(totalOwed - advances);

  const buckets: SupplierAgeingBucketSummary[] = BUCKET_META.map((m) => {
    const amount = roundMoney(creditors.reduce((s, r) => s - r[m.key], 0));
    return {
      ...m,
      amount,
      sharePct: totalOwed > 0 ? (Math.max(0, amount) / totalOwed) * 100 : 0,
    };
  });

  const over90 = roundMoney(
    creditors.reduce((s, r) => s + Math.max(0, -(r.days91To120 + r.days121To180 + r.days181To360 + r.overOneYear)), 0),
  );
  const over180 = roundMoney(
    creditors.reduce((s, r) => s + Math.max(0, -(r.days181To360 + r.overOneYear)), 0),
  );
  const overOneYear = roundMoney(creditors.reduce((s, r) => s + Math.max(0, -r.overOneYear), 0));
  const overOneYearCount = creditors.filter((r) => -r.overOneYear > 0).length;
  const top5Owed = creditors.slice(0, 5).reduce((s, r) => s - r.total, 0);

  return {
    totalOwed,
    advances,
    netPayables,
    creditorCount: creditors.length,
    advanceCount: advanceRows.length,
    over90,
    over180,
    overOneYear,
    overOneYearCount,
    over90Pct: totalOwed > 0 ? (over90 / totalOwed) * 100 : 0,
    overOneYearPct: totalOwed > 0 ? (overOneYear / totalOwed) * 100 : 0,
    top5SharePct: totalOwed > 0 ? (top5Owed / totalOwed) * 100 : 0,
    buckets,
  };
}
