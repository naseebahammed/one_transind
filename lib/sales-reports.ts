import type { Cell } from "./company-data.ts";
import { roundMoney } from "./money.ts";

// Brand wise, manager report and manager target tracking, as the sales team mails them. Each reads the sheets of a workbook as grids (see sheetsFromWorkbook).
// Ported from the dsr project's parsers; dates arrive as "yyyy-mm-dd" text here, not Excel serial numbers.
export type Sheet = { name: string; grid: Cell[][] };

export type BrandRow = { brand: string; sales: number; budgetToDate: number; budget: number; lastYearToDate: number; lastYear: number };
export type BrandReport = { period: string; totalDays: number | null; completedDays: number | null; rows: BrandRow[] };
export type ManagerRow = { manager: string; budget: number; targetToDate: number; sales: number };
export type ManagerDaily = { manager: string; day: string; sales: number };
export type ManagerReport = { period: string; rows: ManagerRow[]; daily: ManagerDaily[] };
export type TrackingRow = { manager: string; budget: number; targetToDate: number; achievement: number; balance: number; dailyRequired: number; tillYesterday: number; yesterday: number };
export type TrackingReport = { period: string; totalDays: number | null; timeGone: number | null; rows: TrackingRow[] };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const amount = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? roundMoney(v) : 0);
const text = (v: unknown) => String(v ?? "").trim();
// "1. SAJID" / "SAJID " -> "SAJID"
const cleanManager = (v: unknown) => text(v).replace(/^\d+\.\s*/, "").toUpperCase();
const isoDate = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

function gridOf(sheets: Sheet[], name: string): Cell[][] {
  const sheet = sheets.find((s) => s.name === name);
  if (!sheet) throw new Error(`Sheet "${name}" not found.`);
  return sheet.grid;
}

export function parseBrandWise(sheets: Sheet[]): BrandReport {
  const rows = gridOf(sheets, "Brand Wise Sale");
  const header = rows.findIndex((r) => text(r[0]).toLowerCase() === "brand");
  if (header < 0) throw new Error('Brand Wise Sale: header row ("Brand") not found.');
  // The header "Nov 2026 Sales" says which month this is.
  const found = text(rows[header][1]).match(/([a-z]{3})[a-z]*\s+(\d{4})/i);
  const month = found ? MONTHS.indexOf(found[1].toLowerCase()) : -1;
  if (!found || month < 0) throw new Error(`Brand Wise Sale: cannot read the month from "${text(rows[header][1])}".`);
  const out: BrandRow[] = [];
  for (const r of rows.slice(header + 1)) {
    const brand = text(r[0]);
    if (!brand) continue;
    if (brand.toLowerCase() === "total") break;
    out.push({ brand: brand.toUpperCase(), sales: amount(r[1]), budgetToDate: amount(r[2]), budget: amount(r[4]), lastYearToDate: amount(r[6]), lastYear: amount(r[8]) });
  }
  if (!out.length) throw new Error("Brand Wise Sale: no brand rows found.");
  return { period: `${found[2]}-${String(month + 1).padStart(2, "0")}-01`, totalDays: amount(rows[0]?.[1]) || null, completedDays: amount(rows[1]?.[1]) || null, rows: out };
}

export function parseManagerReport(sheets: Sheet[]): ManagerReport {
  const consolidated = gridOf(sheets, "Consolidated");
  let managerColumn = -1;
  const header = consolidated.findIndex((r) => (managerColumn = r.findIndex((c) => text(c).toUpperCase() === "MANAGER")) >= 0);
  if (header < 0) throw new Error('Consolidated: header row ("MANAGER") not found.');
  const rows: ManagerRow[] = [];
  for (const r of consolidated.slice(header + 1)) {
    const manager = cleanManager(r[managerColumn]);
    if (!manager || manager === "GRAND TOTAL") break;
    rows.push({ manager, budget: amount(r[managerColumn + 1]), targetToDate: amount(r[managerColumn + 2]), sales: amount(r[managerColumn + 3]) });
  }
  if (!rows.length) throw new Error("Consolidated: no manager rows found.");

  const raw = gridOf(sheets, "DO data");
  const names = raw[0]?.map((c) => text(c).toUpperCase()) ?? [];
  const [managerAt, dateAt, salesAt] = ["MANGER", "DOC_DATE", "SUM(NET_SALES)"].map((n) => names.indexOf(n));
  if (managerAt < 0 || dateAt < 0 || salesAt < 0) throw new Error("DO data: expected columns Manger, DOC_DATE, Sum(NET_SALES).");
  const perDay = new Map<string, number>();
  for (const r of raw.slice(1)) {
    const day = isoDate(r[dateAt]);
    if (!day || !r[managerAt]) continue;
    const key = `${cleanManager(r[managerAt])}|${day}`;
    perDay.set(key, (perDay.get(key) ?? 0) + amount(r[salesAt]));
  }
  const daily = [...perDay].map(([key, sales]) => ({ manager: key.split("|")[0], day: key.split("|")[1], sales: roundMoney(sales) }));
  if (!daily.length) throw new Error("DO data: no dated rows found.");
  const period = daily.map((d) => d.day).sort()[0].slice(0, 8) + "01";
  return { period, rows, daily };
}

/** The sheet holding the "MANAGER | BUDGET | Target ..." header; the month comes from the earliest dated row of "RV Data". */
export function parseManagerTracking(sheets: Sheet[]): TrackingReport {
  for (const { grid } of sheets) {
    // The table does not always start in column A, so find the column holding "MANAGER" next to "BUDGET".
    let at = -1;
    const header = grid.findIndex((r) => (at = r.findIndex((c, i) => text(c).toUpperCase() === "MANAGER" && text(r[i + 1]).toUpperCase() === "BUDGET")) >= 0);
    if (header < 0) continue;
    const rows: TrackingRow[] = [];
    for (const r of grid.slice(header + 1)) {
      const manager = cleanManager(r[at]);
      if (!manager || manager === "GRAND TOTAL") break;
      rows.push({ manager, budget: amount(r[at + 1]), targetToDate: amount(r[at + 2]), achievement: amount(r[at + 3]), balance: amount(r[at + 5]), dailyRequired: amount(r[at + 6]), tillYesterday: amount(r[at + 9]), yesterday: amount(r[at + 10]) });
    }
    if (!rows.length) continue;
    const raw = sheets.find((s) => s.name === "RV Data")?.grid ?? [];
    const dateAt = (raw[0] ?? []).findIndex((c) => text(c).toUpperCase() === "DOC_DATE");
    const first = raw.slice(1).map((r) => isoDate(r[dateAt])).filter((d): d is string => !!d).sort()[0];
    if (!first) throw new Error('Tracking: "RV Data" sheet with DOC_DATE not found, cannot tell the month.');
    return { period: first.slice(0, 8) + "01", totalDays: amount(grid[0]?.[at + 2]) || null, timeGone: amount(grid[1]?.[at + 2]) || null, rows };
  }
  throw new Error('Tracking: header row ("MANAGER", "BUDGET") not found.');
}
