export type FleetExpenseScope = "group" | "trading";

export type FleetExpenseRow = {
  scope: FleetExpenseScope;
  year: number;
  month: number;
  plateNo: string;
  vehicleType: string;
  division: string;
  maintenance: number;
  amc: number;
  fuel: number;
  insurance: number;
  vehicleLegal: number;
};

export type FleetExpenseReport = {
  rows: FleetExpenseRow[];
  scopes: { scope: FleetExpenseScope; year: number; vehicles: number; months: number; total: number }[];
};

type SheetGrid = { name: string; grid: unknown[][] };
type ExpenseField = "maintenance" | "amc" | "fuel" | "insurance" | "vehicleLegal";

const MONTH_NAMES: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function cleanText(v: unknown): string {
  if (v == null || typeof v === "object") return "";
  return String(v).replace(/\s+/g, " ").trim();
}

function cleanDivision(v: unknown): string {
  const text = cleanText(v);
  return /^#(n\/a|ref!|value!|name\?|div\/0!)$/i.test(text) ? "" : text;
}

function parseNumber(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const cleaned = v.replace(/,/g, "").trim();
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function parseMonthHeader(v: unknown, fallbackYear: number): { year: number; month: number } | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return { year: v.getUTCFullYear(), month: v.getUTCMonth() + 1 };
  }
  const text = cleanText(v);
  if (!text) return null;
  const iso = text.match(/^(\d{4})-(\d{2})(?:-\d{2})?/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    if (month >= 1 && month <= 12) return { year, month };
  }
  const byName = MONTH_NAMES[text.toLowerCase()];
  if (byName) return { year: fallbackYear, month: byName };
  const nameWithYear = text.match(/^([a-z]+)\s*[-/]?\s*(\d{4})$/i);
  if (nameWithYear) {
    const m = MONTH_NAMES[nameWithYear[1].toLowerCase()];
    if (m) return { year: Number(nameWithYear[2]), month: m };
  }
  return null;
}

function categoryField(header: string): ExpenseField | null {
  const h = header.toLowerCase();
  if (!h || h === "total") return null;
  if (h.includes("maint")) return "maintenance";
  if (h === "amc") return "amc";
  if (h.includes("fuel")) return "fuel";
  if (h.includes("insur")) return "insurance";
  if (h.includes("legal")) return "vehicleLegal";
  return null;
}

function yearFromSheetName(name: string, fallbackYear: number): number {
  const match = name.match(/\b(20\d{2})\b/);
  return match ? Number(match[1]) : fallbackYear;
}

function parseSheet(sheet: SheetGrid, scope: FleetExpenseScope, fallbackYear: number): FleetExpenseRow[] {
  const monthRow = sheet.grid[0] ?? [];
  const subRow = sheet.grid[1] ?? [];
  const sheetYear = yearFromSheetName(sheet.name, fallbackYear);

  const plateCol = subRow.findIndex((c) => /plate\s*num|vehicle\s*no/i.test(cleanText(c)));
  const typeCol = subRow.findIndex((c) => /vehicle\s*type/i.test(cleanText(c)));
  const divCol = subRow.findIndex((c) => /division/i.test(cleanText(c)));
  if (plateCol < 0) return [];

  const columns: { col: number; year: number; month: number; field: ExpenseField }[] = [];
  for (let c = Math.max(plateCol, typeCol, divCol) + 1; c < subRow.length; c++) {
    const field = categoryField(cleanText(subRow[c]));
    if (!field) continue;
    const period = parseMonthHeader(monthRow[c], sheetYear);
    if (!period) continue;
    columns.push({ col: c, year: period.year, month: period.month, field });
  }
  if (!columns.length) return [];

  const byKey = new Map<string, FleetExpenseRow>();
  for (let r = 2; r < sheet.grid.length; r++) {
    const row = sheet.grid[r];
    if (!row) continue;
    const plateNo = cleanText(row[plateCol]);
    if (!plateNo) continue; // skips blank rows, column total rows, G: TOTAL, and ERP LED BALANCE
    const vehicleType = typeCol >= 0 ? cleanText(row[typeCol]) : "";
    const division = divCol >= 0 ? cleanDivision(row[divCol]) : "";

    const perPeriod = new Map<string, FleetExpenseRow>();
    for (const col of columns) {
      const amount = parseNumber(row[col.col]);
      if (amount === 0) continue;
      const pKey = `${col.year}-${col.month}`;
      let entry = perPeriod.get(pKey);
      if (!entry) {
        entry = {
          scope,
          year: col.year,
          month: col.month,
          plateNo,
          vehicleType,
          division,
          maintenance: 0,
          amc: 0,
          fuel: 0,
          insurance: 0,
          vehicleLegal: 0,
        };
        perPeriod.set(pKey, entry);
      }
      entry[col.field] = round2(entry[col.field] + amount);
    }

    for (const entry of perPeriod.values()) {
      const key = `${entry.scope}:${entry.year}:${entry.month}:${entry.plateNo}`;
      const existing = byKey.get(key);
      if (existing) {
        existing.maintenance = round2(existing.maintenance + entry.maintenance);
        existing.amc = round2(existing.amc + entry.amc);
        existing.fuel = round2(existing.fuel + entry.fuel);
        existing.insurance = round2(existing.insurance + entry.insurance);
        existing.vehicleLegal = round2(existing.vehicleLegal + entry.vehicleLegal);
      } else {
        byKey.set(key, entry);
      }
    }
  }

  return [...byKey.values()];
}

export function parseFleetExpenses(sheets: SheetGrid[], fallbackYear = new Date().getFullYear()): FleetExpenseReport {
  const rows: FleetExpenseRow[] = [];
  for (const sheet of sheets) {
    const subRow = (sheet.grid[1] ?? []).map(cleanText).join(" ").toLowerCase();
    let scope: FleetExpenseScope | null = null;
    if (/fleet\s*expense/i.test(sheet.name) || subRow.includes("plate number")) {
      scope = "group";
    } else if (/trading.*exp/i.test(sheet.name) || (subRow.includes("vehicle no") && subRow.includes("vehicle type"))) {
      scope = "trading";
    }
    if (!scope) continue;
    rows.push(...parseSheet(sheet, scope, fallbackYear));
  }

  if (!rows.length) {
    throw new Error("No fleet expense rows found (expected FLEET EXPENSE or Trading Com. Exp sheet).");
  }

  const summaryMap = new Map<string, { scope: FleetExpenseScope; year: number; vehicles: Set<string>; months: Set<number>; total: number }>();
  for (const r of rows) {
    const key = `${r.scope}:${r.year}`;
    let s = summaryMap.get(key);
    if (!s) {
      s = { scope: r.scope, year: r.year, vehicles: new Set(), months: new Set(), total: 0 };
      summaryMap.set(key, s);
    }
    s.vehicles.add(r.plateNo);
    s.months.add(r.month);
    s.total = round2(s.total + r.maintenance + r.amc + r.fuel + r.insurance + r.vehicleLegal);
  }

  const scopes = [...summaryMap.values()]
    .map((s) => ({ scope: s.scope, year: s.year, vehicles: s.vehicles.size, months: s.months.size, total: s.total }))
    .sort((a, b) => a.scope.localeCompare(b.scope) || b.year - a.year);

  return { rows, scopes };
}
