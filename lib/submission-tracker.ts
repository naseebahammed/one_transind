import { MONTHS, monthStatuses, type FigureSection, type MonthStatus } from "./company-data.ts";

/** Specialized workbooks tracked alongside the core monthly sections. */
export const TRACKER_UPLOADS = [
  ["receipts", "Takings"],
  ["daily", "Daily sales"],
  ["sales", "Monthly sales"],
  ["cogs", "COGS"],
  ["units", "Units"],
] as const;

export type UploadKind = (typeof TRACKER_UPLOADS)[number][0];

export type TrackerCellState = "ok" | "part" | "none" | "na";

export type TrackerColumn = {
  key: string;
  label: string;
  section?: string;
  uploadType?: string;
};

export type TrackerCell = {
  state: TrackerCellState;
  text?: string;
  doneCount: number;
  dueCount: number;
  missingMonths: string[];
};

export type TrackerCompanyInput = {
  id: number;
  name: string;
  sector: string;
  sectorLabel: string;
  propertyType: string;
};

export type TrackerRow = {
  company: TrackerCompanyInput;
  cells: TrackerCell[];
  completedCount: number;
  requiredCount: number;
};

export type TrackerModel = {
  year: number;
  asOfDate: string;
  columns: TrackerColumn[];
  rows: TrackerRow[];
};

const MONTHLY_COLUMNS: readonly [FigureSection | "pnl", string][] = [
  ["pnl", "P&L"],
  ["budget", "Budget"],
  ["people", "People"],
  ["expenses", "Expenses"],
];

export const TRACKER_COLUMNS: TrackerColumn[] = [
  { key: "type", label: "Property type", section: "profile" },
  ...MONTHLY_COLUMNS.map(([key, label]) => ({ key, label, section: key })),
  ...TRACKER_UPLOADS.map(([key, label]) =>
    key === "receipts" ? { key, label, section: "daily" } : { key, label, uploadType: key },
  ),
];

const NOT_REQUIRED_CELL: TrackerCell = {
  state: "na",
  doneCount: 0,
  dueCount: 0,
  missingMonths: [],
};

/** Compacts consecutive month names like ["Jan", "Feb", "Mar", "May"] into "Jan–Mar, May". */
export function compactMonthList(months: readonly string[]): string {
  if (months.length === 0) return "";
  const indices = months.map((name) => MONTHS.indexOf(name)).filter((idx) => idx >= 0);
  if (indices.length !== months.length) return months.join(", ");

  const ranges: string[] = [];
  let start = indices[0];
  let prev = indices[0];

  for (let i = 1; i <= indices.length; i++) {
    const current = indices[i];
    if (current === prev + 1) {
      prev = current;
      continue;
    }
    if (prev - start >= 2) {
      ranges.push(`${MONTHS[start]}–${MONTHS[prev]}`);
    } else if (prev > start) {
      ranges.push(`${MONTHS[start]}, ${MONTHS[prev]}`);
    } else {
      ranges.push(MONTHS[start]);
    }
    start = current;
    prev = current;
  }

  return ranges.join(", ");
}

export function tallyMonthStatuses(statuses: readonly MonthStatus[]): TrackerCell {
  const dueIndices: number[] = [];
  const missingMonths: string[] = [];
  let doneCount = 0;

  statuses.forEach((status, idx) => {
    if (status === "Not due") return;
    dueIndices.push(idx);
    if (status === "Submitted") {
      doneCount += 1;
    } else {
      missingMonths.push(MONTHS[idx]);
    }
  });

  const dueCount = dueIndices.length;
  if (dueCount === 0) return NOT_REQUIRED_CELL;

  const state: TrackerCellState = doneCount === dueCount ? "ok" : doneCount > 0 ? "part" : "none";
  return {
    state,
    text: `${doneCount}/${dueCount}`,
    doneCount,
    dueCount,
    missingMonths,
  };
}

export function buildSubmissionTrackerModel({
  companies,
  year,
  today,
  filledFor,
  uploadsFor,
}: {
  companies: TrackerCompanyInput[];
  year: number;
  today: Date;
  filledFor: (companyId: number) => Record<FigureSection | "pnl", Set<number>>;
  uploadsFor: (companyId: number, kind: UploadKind) => Set<number> | undefined;
}): TrackerModel {
  const asOfDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const rows: TrackerRow[] = companies.map((company) => {
    const filled = filledFor(company.id);

    const profileCell: TrackerCell = company.propertyType
      ? { state: "ok", doneCount: 1, dueCount: 1, missingMonths: [] }
      : { state: "none", doneCount: 0, dueCount: 1, missingMonths: [] };

    const monthlyCells = MONTHLY_COLUMNS.map(([sectionKey]) =>
      tallyMonthStatuses(monthStatuses(sectionKey, year, filled[sectionKey], today)),
    );

    const uploadCells = TRACKER_UPLOADS.map(([uploadKey]) => {
      const months = uploadsFor(company.id, uploadKey);
      return months ? tallyMonthStatuses(monthStatuses("pnl", year, months, today)) : NOT_REQUIRED_CELL;
    });

    const cells = [profileCell, ...monthlyCells, ...uploadCells];
    const requiredCells = cells.filter((cell) => cell.state !== "na");
    const completedCount = requiredCells.filter((cell) => cell.state === "ok").length;

    return {
      company,
      cells,
      completedCount,
      requiredCount: requiredCells.length,
    };
  });

  return {
    year,
    asOfDate,
    columns: TRACKER_COLUMNS,
    rows,
  };
}

export function describePendingCell(column: TrackerColumn, cell: TrackerCell): string | null {
  if (cell.state === "ok" || cell.state === "na") return null;
  if (column.key === "type") {
    return `${column.label}: Not set on company profile`;
  }
  const rangeText = compactMonthList(cell.missingMonths);
  if (cell.state === "none") {
    return rangeText ? `${column.label}: Missing ${rangeText} (0/${cell.dueCount} submitted)` : `${column.label}: Missing`;
  }
  return `${column.label}: Missing ${rangeText} (${cell.doneCount}/${cell.dueCount} submitted)`;
}

/** Builds a clean plain-text follow-up summary ready to paste into email, Teams, or WhatsApp. */
export function formatFollowUpSummary({
  year,
  asOfDate,
  columns,
  rows,
  sectorFilterLabel,
}: {
  year: number;
  asOfDate: string;
  columns: readonly TrackerColumn[];
  rows: readonly TrackerRow[];
  sectorFilterLabel?: string;
}): string {
  const pendingRows = rows.filter((row) => row.completedCount < row.requiredCount);
  const scopeTitle = sectorFilterLabel ? ` — ${sectorFilterLabel}` : "";

  if (pendingRows.length === 0) {
    return `Transind Holding — Submission Tracker (${year}${scopeTitle})\nAll ${rows.length} active companies have submitted every required report as of ${asOfDate}.`;
  }

  const header = [
    `Transind Holding — Pending Monthly Submissions (${year}${scopeTitle})`,
    `As of ${asOfDate} · ${pendingRows.length} of ${rows.length} ${rows.length === 1 ? "company has" : "companies have"} pending items:`,
    "",
  ];

  const blocks = pendingRows.map((row) => {
    const bullets = row.cells
      .map((cell, idx) => describePendingCell(columns[idx], cell))
      .filter((line): line is string => line !== null)
      .map((line) => `  - ${line}`);
    return [`• ${row.company.name} (${row.company.sectorLabel}) — ${row.completedCount}/${row.requiredCount} complete:`, ...bullets].join("\n");
  });

  return [...header, blocks.join("\n\n")].join("\n");
}

export function formatCompanyFollowUp(year: number, columns: readonly TrackerColumn[], row: TrackerRow): string {
  const bullets = row.cells
    .map((cell, idx) => describePendingCell(columns[idx], cell))
    .filter((line): line is string => line !== null)
    .map((line) => `- ${line}`);
  if (bullets.length === 0) {
    return `${row.company.name} (${year}): All required reports are complete.`;
  }
  return [`Pending ${year} submissions for ${row.company.name}:`, ...bullets].join("\n");
}
