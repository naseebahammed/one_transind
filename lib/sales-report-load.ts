import { readWorkbook, sheetsFromWorkbook } from "@/lib/company-template";
import { saveBrandWise, saveManagerReport, saveManagerTracking } from "@/lib/sales-report-records";
import { parseBrandWise, parseManagerReport, parseManagerTracking } from "@/lib/sales-reports";

// Mailed sales-team reports that fill their own tables instead of a company's figures.
export const SALES_REPORT_TYPES = ["brand_wise", "manager_report", "manager_tracking"];

/** Parses and saves one mailed report; throwing refuses the file and saves nothing. */
export async function loadSalesReport(type: string, file: Buffer): Promise<{ rows: number; ok: string }> {
  const sheets = sheetsFromWorkbook(await readWorkbook(file));
  if (type === "brand_wise") {
    const report = parseBrandWise(sheets);
    return { rows: await saveBrandWise(report), ok: `Loaded ${report.rows.length} brands for ${report.period.slice(0, 7)}.` };
  }
  if (type === "manager_report") {
    const report = parseManagerReport(sheets);
    return { rows: await saveManagerReport(report), ok: `Loaded ${report.rows.length} managers and ${report.daily.length} daily rows for ${report.period.slice(0, 7)}.` };
  }
  if (type === "manager_tracking") {
    const report = parseManagerTracking(sheets);
    return { rows: await saveManagerTracking(report), ok: `Loaded ${report.rows.length} managers for ${report.period.slice(0, 7)}.` };
  }
  throw new Error(`Unknown sales report type ${type}.`);
}
