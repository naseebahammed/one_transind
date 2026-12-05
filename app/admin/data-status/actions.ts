"use server";

import { revalidatePath, updateTag } from "next/cache";
import { listCompanies } from "@/lib/companies";
import { listAllFilledMonths } from "@/lib/company-figures";
import { addLog } from "@/lib/db";
import { GuardError, requireAdmin } from "@/lib/guard";
import { cleanText } from "@/lib/input-validation";
import { REPORTS_CACHE_TAG } from "@/lib/reports";
import { SALES_CACHE_TAG, SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";
import { listSectors } from "@/lib/sectors";
import { buildSubmissionTrackerModel } from "@/lib/submission-tracker";
import { buildSubmissionTrackerWorkbook } from "@/lib/submission-tracker-excel";
import { listUploadMonths } from "@/lib/upload-months";
import { warmSalesCache } from "@/lib/warm-sales-cache";

export async function refreshAndWarmSalesCache() {
  await requireAdmin("mutation");
  updateTag(SALES_CACHE_TAG);
  updateTag(SALES_ERP_CACHE_TAG);
  updateTag(REPORTS_CACHE_TAG);
  const { ok, failed, durationMs } = await warmSalesCache();
  await addLog(`Warmed sales & report caches (${ok} ok${failed ? `, ${failed} failed` : ""}, ${(durationMs / 1000).toFixed(1)}s)`, failed === 0, ok);
  for (const p of ["/dashboard", "/sales", "/trading", "/customers", "/logistics", "/admin", "/admin/data-status", "/admin/activity"]) {
    revalidatePath(p);
  }
}

export async function exportSubmissionTrackerAction(
  yearInput: number,
  sectorFilterInput = "",
): Promise<{ fileName: string; base64: string } | { error: string }> {
  try {
    await requireAdmin("mutation");
  } catch (e) {
    if (e instanceof GuardError) return { error: e.message };
    throw e;
  }

  const today = new Date();
  const thisYear = today.getFullYear();
  const allowedYears = [thisYear - 2, thisYear - 1, thisYear];
  const year = allowedYears.includes(Number(yearInput)) ? Number(yearInput) : thisYear;
  const sectorKey = cleanText(sectorFilterInput, 40);

  const [allCompanies, sectors, filledFor, uploadsFor] = await Promise.all([
    listCompanies(),
    listSectors(),
    listAllFilledMonths(year),
    listUploadMonths(year),
  ]);

  const sectorMap = new Map(sectors);
  const activeCompanies = allCompanies
    .filter((company) => company.active && !company.hidden && (!sectorKey || company.sector === sectorKey))
    .map((company) => ({
      id: company.id,
      name: company.name,
      sector: company.sector,
      sectorLabel: sectorMap.get(company.sector) ?? company.sector,
      propertyType: company.property_type ?? "",
    }));

  const model = buildSubmissionTrackerModel({
    companies: activeCompanies,
    year,
    today,
    filledFor,
    uploadsFor,
  });

  const workbook = buildSubmissionTrackerWorkbook(model);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const safeSectorSlug = sectorKey ? `-${sectorKey.replace(/[^a-z0-9_-]/gi, "")}` : "";

  return {
    fileName: `transind-submission-tracker-${year}${safeSectorSlug}.xlsx`,
    base64: buffer.toString("base64"),
  };
}
