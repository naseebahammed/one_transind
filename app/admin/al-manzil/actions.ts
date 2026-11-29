"use server";
import { GuardError, requireAdmin, withUploadSlot } from "@/lib/guard";
import { cleanText, isValidFigureAmount, parsePositiveIntId } from "@/lib/input-validation";
import { inspectWorkbookArchive, sanitizeUploadFileName } from "@/lib/upload-security";
import { revalidatePath } from "next/cache";
import { listAccounts } from "@/lib/accounts";
import { branchOf } from "@/lib/branches";
import { getCompany } from "@/lib/companies";
import { deleteDailyYearRows, deleteFigureYear, linesOf, recordRejected, setFigure, type Upload } from "@/lib/company-figures";
import { MAX_UPLOAD_BYTES } from "@/lib/company-template";
import { addLog } from "@/lib/db";
import { loadReportFile, REPORT_LABEL, refresh } from "@/lib/report-load";
import { MONTHS } from "@/lib/format";

export type UploadState = { error?: string; ok?: string };

/** One upload form for every report type: "pnl" (monthly P&L workbook), "daily" (daily sales report), "units" (per unit-type sales) or "sales" (monthly sales template), as .xlsx or .csv. */
export async function uploadReport(_: UploadState, f: FormData): Promise<UploadState> {
  let admin: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    admin = await requireAdmin("upload");
  } catch (e) {
    if (e instanceof GuardError) return { error: e.message };
    throw e;
  }

  try {
    return await withUploadSlot(admin.email, async () => {
      const type = cleanText(f.get("type"), 30), companyId = parsePositiveIntId(f.get("companyId")), file = f.get("file");
      if (!(type in REPORT_LABEL)) return { error: "Unknown report type." };
      if (!companyId) return { error: "Company not found." };
      const company = await getCompany(companyId);
      if (!company) return { error: "Company not found." };
      const branchId = await branchOf(company.id, f.get("branchId"));
      if (branchId === undefined) return { error: "Branch not found." };
      if (!(file instanceof File) || !file.size) return { error: "Choose an .xlsx or .csv file." };
      if (file.size > MAX_UPLOAD_BYTES) return { error: "The file must be under 7 MB." };
      const buf = Buffer.from(await file.arrayBuffer());
      const archiveCheck = inspectWorkbookArchive(buf);
      if (!archiveCheck.ok) return { error: archiveCheck.error };
      const safeName = sanitizeUploadFileName(file.name);
      const u: Upload = { companyId: company.id, section: type, name: safeName, type: archiveCheck.mimeType, buf, branchId, uploadedBy: admin.email };
      try {
        const { rows, ok } = await loadReportFile(type, company, u, Number(f.get("year")));
        await addLog(`${company.name}: ${REPORT_LABEL[type]} uploaded (${safeName})`, true, rows);
        refresh();
        return { ok };
      } catch (e) {
        const error = (e as Error).message;
        await recordRejected(u, error);
        await addLog(`${company.name}: ${REPORT_LABEL[type]} rejected (${safeName})`, false, 0);
        refresh();
        return { error };
      }
    });
  } catch (e) {
    if (e instanceof GuardError) return { error: e.message };
    throw e;
  }
}

const validYear = (year: number) => Number.isInteger(year) && year >= 2000 && year <= 2100;

async function companyFrom(key: string) {
  const id = parsePositiveIntId(key);
  if (!id) return null;
  return (await getCompany(id)) ?? null;
}

async function saveCell(section: string, year: number, key: string, main: string, sub: string, month: number, value: number, unitType = "") {
  if (!validYear(year)) return "Invalid year.";
  if (!Number.isInteger(month) || month < 0 || month > 11) return "Invalid month.";
  if (!isValidFigureAmount(value)) return "Enter a valid amount.";
  const company = await companyFrom(key);
  if (!company) return "Company not found.";
  const refused = await setFigure(company.id, section, year, month, main, sub, unitType, value);
  if (refused) return refused;
  await addLog(`${company.name}: ${REPORT_LABEL[section]} ${unitType || main} / ${sub} ${MONTHS[month]} ${year} set to ${value}`);
  refresh();
}

/** Save one edited figure: year + key bind first so the client component gets a plain (main, sub, month, value) action. */
export async function savePnlCell(year: number, key: string, main: string, sub: string, month: number, value: number) {
  try {
    await requireAdmin("mutation");
  } catch (e) {
    if (e instanceof GuardError) return e.message;
    throw e;
  }
  const safeMain = cleanText(main, 80), safeSub = cleanText(sub, 80);
  if (!(await listAccounts()).some((a) => a.main === safeMain && a.sub === safeSub)) return "Unknown account.";
  return saveCell("pnl", year, key, safeMain, safeSub, month, value);
}

/** One edited monthly sales figure, for companies with no daily report. A hotel's monthly sales are calculated from its daily rows. */
export async function saveSalesCell(year: number, key: string, main: string, sub: string, month: number, value: number) {
  try {
    await requireAdmin("mutation");
  } catch (e) {
    if (e instanceof GuardError) return e.message;
    throw e;
  }
  const safeMain = cleanText(main, 80), safeSub = cleanText(sub, 80);
  if ((await linesOf("sales")).get(safeSub) !== safeMain) return "Unknown sales line.";
  return saveCell("sales", year, key, safeMain, safeSub, month, value);
}

/** One edited unit-type figure. In the grid the unit type shows as the group, so "main" here is the unit type. */
export async function saveUnitsCell(year: number, key: string, main: string, sub: string, month: number, value: number) {
  try {
    await requireAdmin("mutation");
  } catch (e) {
    if (e instanceof GuardError) return e.message;
    throw e;
  }
  const safeSub = cleanText(sub, 80);
  const group = (await linesOf("units")).get(safeSub);
  const unitType = cleanText(main, 40);
  if (!group || !unitType) return "Unknown unit line.";
  return saveCell("units", year, key, group, safeSub, month, value, unitType);
}

/** Delete one year's P&L statement for a company. */
export async function deletePnlYear(f: FormData) {
  await requireAdmin("mutation");
  const year = Number(f.get("year"));
  if (!validYear(year)) return;
  const company = await companyFrom(cleanText(f.get("key"), 20));
  if (!company) return;
  await deleteFigureYear(company.id, "pnl", year);
  await addLog(`${company.name}: P&L ${year} deleted`);
  refresh();
}

/** Delete one year of a company's monthly sales: its daily rows and any monthly sales figures. */
export async function deleteDailyYear(f: FormData) {
  await requireAdmin("mutation");
  const year = Number(f.get("year"));
  if (!validYear(year)) return;
  const company = await companyFrom(cleanText(f.get("key"), 20));
  if (!company) return;
  await deleteDailyYearRows(company.id, year);
  await deleteFigureYear(company.id, "sales", year);
  await addLog(`${company.name}: monthly sales ${year} deleted`);
  refresh();
}
