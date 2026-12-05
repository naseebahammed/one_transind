import ExcelJS from "exceljs";
import { compactMonthList, type TrackerCell, type TrackerModel } from "./submission-tracker.ts";

function formatMatrixCellText(cell: TrackerCell): string {
  if (cell.state === "na") return "—";
  if (cell.state === "ok") return cell.dueCount > 1 ? `Complete (${cell.doneCount}/${cell.dueCount})` : "Complete";
  if (cell.state === "none") return cell.missingMonths.length ? `Missing (${compactMonthList(cell.missingMonths)})` : "Missing";
  return `${cell.doneCount}/${cell.dueCount} (Missing: ${compactMonthList(cell.missingMonths)})`;
}

/** Builds a two-sheet Excel workbook: Sheet 1 = Submission Matrix, Sheet 2 = Missing Items Follow-Up. */
export function buildSubmissionTrackerWorkbook(model: TrackerModel): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();

  // Sheet 1: Full Submission Matrix
  const matrixSheet = workbook.addWorksheet("Submission Matrix", {
    views: [{ state: "frozen", xSplit: 1, ySplit: 2 }],
  });

  const titleRow = matrixSheet.addRow([
    `Transind Holding — Submission Tracker (${model.year}) · Generated ${model.asOfDate}`,
  ]);
  titleRow.font = { bold: true, size: 12 };

  const headerRow = matrixSheet.addRow([
    "Company",
    "Sector",
    ...model.columns.map((col) => col.label),
    "Completed",
  ]);
  headerRow.font = { bold: true };

  for (const row of model.rows) {
    const excelRow = matrixSheet.addRow([
      row.company.name,
      row.company.sectorLabel,
      ...row.cells.map(formatMatrixCellText),
      `${row.completedCount}/${row.requiredCount}`,
    ]);

    row.cells.forEach((cell, idx) => {
      const targetCell = excelRow.getCell(idx + 3);
      if (cell.state === "ok") {
        targetCell.font = { color: { argb: "FF047857" } };
      } else if (cell.state === "part") {
        targetCell.font = { color: { argb: "FFB45309" }, bold: true };
      } else if (cell.state === "none") {
        targetCell.font = { color: { argb: "FFDC2626" }, bold: true };
      } else {
        targetCell.font = { color: { argb: "FF94A3B8" } };
      }
    });
  }

  if (model.rows.length > 0) {
    const footerCounts = model.columns.map((_, colIdx) => {
      const requiredRows = model.rows.filter((row) => row.cells[colIdx].state !== "na");
      if (!requiredRows.length) return "—";
      const okRows = requiredRows.filter((row) => row.cells[colIdx].state === "ok");
      return `${okRows.length}/${requiredRows.length}`;
    });
    const fullCompleteCompanies = model.rows.filter((row) => row.completedCount === row.requiredCount).length;
    const footerRow = matrixSheet.addRow([
      "Companies complete",
      "",
      ...footerCounts,
      `${fullCompleteCompanies}/${model.rows.length}`,
    ]);
    footerRow.font = { bold: true };
  }

  matrixSheet.getColumn(1).width = 30;
  matrixSheet.getColumn(2).width = 22;
  model.columns.forEach((_, idx) => {
    matrixSheet.getColumn(idx + 3).width = 22;
  });
  matrixSheet.getColumn(model.columns.length + 3).width = 14;

  // Sheet 2: Actionable Follow-Up List (one row per missing/partial report)
  const followUpSheet = workbook.addWorksheet("Missing Items Follow-Up", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const followUpHeader = followUpSheet.addRow([
    "Company",
    "Sector",
    "Report / Requirement",
    "Status",
    "Submitted",
    "Missing Months / Action Needed",
  ]);
  followUpHeader.font = { bold: true };

  for (const row of model.rows) {
    row.cells.forEach((cell, colIdx) => {
      if (cell.state === "ok" || cell.state === "na") return;
      const column = model.columns[colIdx];
      const statusLabel = cell.state === "none" ? "Missing" : "Partial";
      const submittedLabel = column.key === "type" ? "0/1" : `${cell.doneCount}/${cell.dueCount}`;
      const detail =
        column.key === "type"
          ? "Assign property / business type on Company profile"
          : compactMonthList(cell.missingMonths);

      const itemRow = followUpSheet.addRow([
        row.company.name,
        row.company.sectorLabel,
        column.label,
        statusLabel,
        submittedLabel,
        detail,
      ]);
      itemRow.getCell(4).font = {
        color: { argb: cell.state === "none" ? "FFDC2626" : "FFB45309" },
        bold: true,
      };
    });
  }

  followUpSheet.getColumn(1).width = 30;
  followUpSheet.getColumn(2).width = 22;
  followUpSheet.getColumn(3).width = 20;
  followUpSheet.getColumn(4).width = 14;
  followUpSheet.getColumn(5).width = 14;
  followUpSheet.getColumn(6).width = 38;

  return workbook;
}
