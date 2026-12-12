// Reads the "BANK POSITION" sheet of the Bank Position workbook: per bank, per account, one row per facility (overdraft, LTR, term loan, guarantees...). Amounts in QAR.
// Pure (no database) so `node --test` can load it. The sheet's own TOTAL rows and bank roll-up blocks are ignored: they are sums of the rows read here, so keeping them would double-count.
// Sign is kept as the sheet gives it: money owed to the bank (overdraft, loans, guarantees issued) is negative, cash held is positive.
import { roundMoney } from "./money.ts";

export type BankPositionRow = {
  bank: string;
  account: string;
  facility: string;
  creditLimit: number | null;
  rate: number | null;
  used: number;
  available: number | null;
};

const text = (c: unknown) => String(c ?? "").replace(/\s+/g, " ").trim();
const isNumber = (c: unknown): c is number => typeof c === "number" && Number.isFinite(c);

// Heading text -> bank name. The first match wins, so "Oman Arab Bank" is listed before "Arab Bank".
const BANKS: [RegExp, string][] = [
  [/^oman arab bank/i, "Oman Arab Bank"], [/^(doha bank)/i, "Doha Bank"], [/^(qatar national bank|qnb)\b/i, "QNB"], [/^arab bank/i, "Arab Bank"],
  [/^(commercial bank in qatar|cbq)\b/i, "CBQ"], [/^mashreq/i, "Mashreq"], [/^hsbc/i, "HSBC"], [/^other(s| account)/i, "Other"],
];
const bankOf = (heading: string) => BANKS.find(([pattern]) => pattern.test(heading))?.[1] ?? null;

/** The report date: Excel stores it as a serial number (days since 1899-12-30) or the reader hands back a Date. */
function dateOf(cell: unknown): string | null {
  if (cell instanceof Date) return isNaN(+cell) ? null : cell.toISOString().slice(0, 10);
  if (typeof cell === "string" && /^\d{4}-\d{2}-\d{2}$/.test(cell)) return cell; // the workbook reader hands real date cells over as ISO text
  if (isNumber(cell) && cell > 40000 && cell < 80000) return new Date(Math.round((cell - 25569) * 86400000)).toISOString().slice(0, 10);
  return null;
}

/** A sheet qualifies when a row near the top starts with "BANK POSITION AS OF" (or the newer "Bank Position (Bank-Wise) Report as of") and carries a real date cell (the old 2015 sheet has the date only as text). */
export function bankPositionDate(grid: unknown[][]): string | null {
  for (const row of grid.slice(0, 6)) {
    if (!/^bank position (\(bank-wise\) report )?as of/i.test(row.map(text).find(Boolean) ?? "")) continue;
    const found = row.map(dateOf).find((d) => d);
    if (found) return found;
  }
  return null;
}

/** Of several sheets, the one holding the latest dated bank position. */
export function pickBankPositionSheet<T extends { grid: unknown[][] }>(sheets: T[]): { sheet: T; asOf: string } | null {
  const dated = sheets.flatMap((sheet) => { const asOf = bankPositionDate(sheet.grid); return asOf ? [{ sheet, asOf }] : []; });
  return dated.sort((a, b) => b.asOf.localeCompare(a.asOf))[0] ?? null;
}

/** The newer "Bank Position (Bank-Wise)" sheet: facility types down the side, one Limit / Used / Rate block per bank across the top. The TOTAL rows and columns are sums of what is read here, so they are left out. */
function parseBankWise(grid: unknown[][], asOf: string, top: number) {
  const rows: BankPositionRow[] = [], errors: string[] = [];
  const labelCol = grid[top].findIndex((c) => /^type of facility$/i.test(text(c)));
  const names = grid[top], subs = grid[top + 1] ?? [];
  const banks: { bank: string; limit: number; used: number; rate: number }[] = [];
  for (let c = labelCol + 1; c < names.length; c++) {
    const heading = text(names[c]);
    if (!heading || heading === text(names[c - 1])) continue; // empty, or the rest of a merged heading (Excel repeats it in every cell)
    if (/^total/i.test(heading)) break;
    const bank = bankOf(heading);
    if (!bank) { errors.push(`Unknown bank heading "${heading}".`); continue; }
    let end = c + 1;
    while (end < names.length && (!text(names[end]) || text(names[end]) === heading)) end++;
    const find = (word: RegExp) => { for (let k = c; k < end; k++) if (word.test(text(subs[k]))) return k; return -1; };
    banks.push({ bank, limit: find(/^limit/i), used: find(/^used/i), rate: find(/^rate/i) });
  }
  for (let r = top + 2; r < grid.length; r++) {
    const facility = text(grid[r][labelCol]);
    if (!facility) break;
    if (/^total/i.test(facility)) continue;
    for (const b of banks) {
      const cell = (k: number) => (k < 0 ? null : grid[r][k]);
      const usedCell = cell(b.used), limitCell = cell(b.limit), rateCell = cell(b.rate);
      const used = usedCell === null || usedCell === undefined || text(usedCell) === "" ? 0 : isNumber(usedCell) ? usedCell : NaN;
      if (Number.isNaN(used)) { errors.push(`Row ${r + 1} (${facility}, ${b.bank}): "${text(usedCell)}" is not a number.`); continue; }
      const creditLimit = isNumber(limitCell) ? limitCell : null;
      if (used === 0 && !creditLimit) continue; // facility with nothing on it
      const rate = isNumber(rateCell) && rateCell >= 0 && rateCell <= 1 ? rateCell : null;
      rows.push({ bank: b.bank, account: "—", facility, creditLimit: creditLimit === null ? null : roundMoney(creditLimit), rate, used: roundMoney(used), available: null });
    }
  }
  if (!rows.length && !errors.length) errors.push("No facility rows were found in the bank position sheet.");
  return { asOf, rows, errors };
}

export function parseBankPosition(grid: unknown[][]): { asOf: string | null; rows: BankPositionRow[]; errors: string[] } {
  const asOf = bankPositionDate(grid);
  if (!asOf) return { asOf, rows: [], errors: ["No 'BANK POSITION AS OF' row with a date was found. Upload the sheet that holds the current bank position."] };
  const bankWiseTop = grid.findIndex((row) => row.some((c) => /^type of facility$/i.test(text(c))));
  if (bankWiseTop >= 0) return parseBankWise(grid, asOf, bankWiseTop);

  const rows: BankPositionRow[] = [], errors: string[] = [], seenBlocks = new Set<string>();
  let bank = "", title = "", inBlock = false, skipBlock = false, block: BankPositionRow[] = [], account = "";

  const closeBlock = () => {
    // The same account pasted twice (Champion Cleaners appears in two places) is read once; a different account with equal figures is not a copy.
    const signature = `${bank}|${account.match(/\d{4,}/)?.[0] ?? title}|${block.map((r) => r.facility + r.used).join(",")}`;
    if (!skipBlock && block.length && !seenBlocks.has(signature)) { seenBlocks.add(signature); rows.push(...block); }
    inBlock = false; block = [];
  };

  grid.forEach((row, index) => {
    const first = text(row[0]);
    const rest = row.slice(1, 5);
    const textOnly = first !== "" && rest.every((c) => c === null || c === undefined || text(c) === "");
    if (/^facility$/i.test(first)) {
      if (inBlock) closeBlock();
      inBlock = true; account = title;
      // Roll-up blocks ("DOHA BANK TOTAL", the group block with no title) are sums of the account blocks.
      skipBlock = !title || /total/i.test(title);
      return;
    }
    if (textOnly && (!inBlock || !/^total\b/i.test(first))) {
      const named = bankOf(first);
      if (named) bank = named;
      if (!inBlock) title = first;
      else if (/\d{4,}/.test(first)) account = first; // a second account listed inside one block (CBQ Top Clean)
      return;
    }
    if (!inBlock || first === "") return;
    if (/^total\b/i.test(first) && first.includes("=")) { closeBlock(); title = ""; return; }
    if (/total|^other account/i.test(first)) return; // summary lines the sheet puts under the "OTHER ACCOUNT" list

    const [limitCell, rateCell, usedCell, availableCell] = [row[1], row[2], row[3], row[4]];
    const used = usedCell === null || usedCell === undefined || text(usedCell) === "" ? 0 : isNumber(usedCell) ? usedCell : NaN;
    if (Number.isNaN(used)) { errors.push(`Row ${index + 1} (${first}): "${text(usedCell)}" is not a number.`); return; }
    const creditLimit = isNumber(limitCell) ? limitCell : null; // text such as "11.500M" only appears in the summary blocks that are skipped
    const available = isNumber(availableCell) ? availableCell : null;
    // The sheet has one rate cell holding 409909.032 on a current account (a typing slip); a rate is a fraction, so anything above 1 is not kept.
    const rate = isNumber(rateCell) && rateCell >= 0 && rateCell <= 1 ? rateCell : null;
    if (!bank) { errors.push(`Row ${index + 1} (${first}): no bank heading above it.`); return; }
    if (used === 0 && !creditLimit && !available) return; // facility with nothing on it
    block.push({ bank, account: account || "—", facility: first, creditLimit: creditLimit === null ? null : roundMoney(creditLimit), rate, used: roundMoney(used), available: available === null ? null : roundMoney(available) });
  });
  if (inBlock) closeBlock();
  if (!rows.length && !errors.length) errors.push("No facility rows were found in the bank position sheet.");
  return { asOf, rows, errors };
}

export type BankPositionHistoryRow = { asOf: string; bank: string; facility: string; used: number };
export type BankPositionKind = "cash" | "borrowing" | "guarantee";

/** Totals per report date, oldest first: cash held, borrowing, net debt and guarantees as positive amounts, plus borrowing per bank (0 where a bank has none that day). */
export function bankPositionTrend(history: BankPositionHistoryRow[]) {
  const dates = [...new Set(history.map((r) => r.asOf))].sort();
  const banks = [...new Set(history.map((r) => r.bank))];
  const sum = (date: string, kind: BankPositionKind, bank?: string) =>
    history.filter((r) => r.asOf === date && (!bank || r.bank === bank) && bankPositionKind(r) === kind).reduce((total, r) => total + r.used, 0);
  const cash = dates.map((d) => sum(d, "cash"));
  const borrowing = dates.map((d) => 0 - sum(d, "borrowing"));
  const guarantees = dates.map((d) => 0 - sum(d, "guarantee"));
  return {
    dates,
    cash,
    borrowing,
    netDebt: dates.map((_, i) => roundMoney(borrowing[i] - cash[i])),
    guarantees,
    borrowingByBank: banks.map((bank) => ({ bank, values: dates.map((d) => 0 - sum(d, "borrowing", bank)) })),
  };
}

/** Guarantees and letters of credit are commitments, not drawn cash; other negative rows are borrowing (overdraft, LTR, DCF, loans); positive rows are cash held. */
export function bankPositionKind(row: Pick<BankPositionRow, "facility" | "used">): BankPositionKind {
  if (/\bl\/?[gc]\b|tender|performance|\bbond\b/i.test(row.facility)) return "guarantee";
  return row.used > 0 ? "cash" : "borrowing";
}

/** Remaining headroom on a facility: uses the sheet's explicit Available column when present, otherwise derives Limit - |Used| for credit facilities. */
export function facilityAvailable(row: Pick<BankPositionRow, "facility" | "creditLimit" | "used" | "available">): number | null {
  if (row.available !== null) return row.available;
  if (bankPositionKind(row) === "cash") return null;
  if (row.creditLimit === null || row.creditLimit <= 0) return null;
  return roundMoney(Math.max(0, row.creditLimit - Math.abs(row.used)));
}

/** Drawn percentage of a credit facility's limit (0-100+, or null if no credit limit applies). */
export function facilityUtilization(row: Pick<BankPositionRow, "facility" | "creditLimit" | "used">): number | null {
  if (bankPositionKind(row) === "cash") return null;
  if (row.creditLimit === null || row.creditLimit <= 0) return null;
  return (Math.abs(row.used) / row.creditLimit) * 100;
}

/** High-level debt bucket for CFO debt-structure reporting. */
export function facilityGroupName(facility: string): string {
  if (/over\s*draft/i.test(facility)) return "Overdraft";
  if (/\bdcf\b/i.test(facility)) return "DCF";
  if (/\bltr\b|trust\s*receipt|trade/i.test(facility)) return "LTR / Trade Finance";
  if (/loan/i.test(facility)) return "Term Loans";
  return "Other Funded";
}

export type BankPositionSummary = {
  cash: number;
  borrowing: number;
  netDebt: number;
  guarantees: number;
  borrowingLimit: number;
  guaranteeLimit: number;
  availableRoom: number;
  utilizationPct: number | null;
  guaranteeUtilizationPct: number | null;
  annualInterest: number;
  wacd: number | null;
};

/** CFO treasury rollup across any slice of bank position rows (group-wide or a single bank). */
export function bankPositionSummary(rows: BankPositionRow[]): BankPositionSummary {
  let cash = 0, borrowing = 0, guarantees = 0, borrowingLimit = 0, guaranteeLimit = 0, availableRoom = 0;
  let annualInterest = 0, ratedBorrowing = 0;
  for (const r of rows) {
    const kind = bankPositionKind(r);
    if (kind === "cash") {
      cash += r.used;
    } else if (kind === "borrowing") {
      const owed = Math.max(0, -r.used);
      borrowing += owed;
      if (r.creditLimit !== null && r.creditLimit > 0) borrowingLimit += r.creditLimit;
      const room = facilityAvailable(r);
      if (room !== null && room > 0) availableRoom += room;
      if (r.rate !== null && owed > 0) {
        annualInterest += owed * r.rate;
        ratedBorrowing += owed;
      }
    } else {
      const issued = Math.max(0, -r.used);
      guarantees += issued;
      if (r.creditLimit !== null && r.creditLimit > 0) guaranteeLimit += r.creditLimit;
    }
  }
  return {
    cash: roundMoney(cash),
    borrowing: roundMoney(borrowing),
    netDebt: roundMoney(borrowing - cash),
    guarantees: roundMoney(guarantees),
    borrowingLimit: roundMoney(borrowingLimit),
    guaranteeLimit: roundMoney(guaranteeLimit),
    availableRoom: roundMoney(availableRoom),
    utilizationPct: borrowingLimit > 0 ? (borrowing / borrowingLimit) * 100 : null,
    guaranteeUtilizationPct: guaranteeLimit > 0 ? (guarantees / guaranteeLimit) * 100 : null,
    annualInterest: roundMoney(annualInterest),
    wacd: ratedBorrowing > 0 ? (annualInterest / ratedBorrowing) * 100 : null,
  };
}

export type UtilizationAlert = {
  bank: string;
  account: string;
  facility: string;
  utilizationPct: number;
  available: number;
  creditLimit: number;
  severity: "bad" | "warn";
};

/** Borrowing lines at or above thresholdPct (default 85%) utilization, ordered highest first. */
export function highUtilizationAlerts(rows: BankPositionRow[], thresholdPct = 85): UtilizationAlert[] {
  const alerts: UtilizationAlert[] = [];
  for (const r of rows) {
    if (bankPositionKind(r) !== "borrowing") continue;
    const util = facilityUtilization(r);
    if (util === null || util < thresholdPct || r.creditLimit === null) continue;
    const avail = Math.max(0, facilityAvailable(r) ?? 0);
    alerts.push({
      bank: r.bank,
      account: r.account,
      facility: r.facility,
      utilizationPct: util,
      available: avail,
      creditLimit: r.creditLimit,
      severity: util >= 90 ? "bad" : "warn",
    });
  }
  return alerts.sort((a, b) => b.utilizationPct - a.utilizationPct);
}
