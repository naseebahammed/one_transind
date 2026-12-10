"use server";
import { revalidatePath, updateTag } from "next/cache";
import { readWorkbook, gridFromWorkbook, sheetsFromWorkbook, MAX_UPLOAD_BYTES } from "@/lib/company-template";
import { parseCustomerRebate } from "@/lib/customer-rebate";
import { CUSTOMER_REBATE_CACHE_TAG, saveCustomerRebate } from "@/lib/customer-rebate-records";
import { addLog } from "@/lib/db";
import { GuardError, requireAdmin, withUploadSlot } from "@/lib/guard";
import { parseSalesExpense } from "@/lib/sales-expense";
import { SALES_EXPENSE_CACHE_TAG, saveSalesExpense } from "@/lib/sales-expense-records";
import { sanitizeUploadFileName } from "@/lib/upload-security";

export type TradingReportUploadState = { error?: string; ok?: string };

function guardFailure(e: unknown): TradingReportUploadState {
  if (e instanceof GuardError) return { error: e.message };
  throw e;
}

/** Size-checks and reads the one workbook of a form; `save` stores it and returns the success message. Any bad row refuses the file. */
async function uploadWorkbook(email: string, f: FormData, job: string, save: (workbook: Awaited<ReturnType<typeof readWorkbook>>) => Promise<string>): Promise<TradingReportUploadState> {
  try {
    return await withUploadSlot(email, async () => {
      const file = f.get("file");
      if (!(file instanceof File) || !file.size) return { error: "Choose the .xlsx file." };
      if (file.size > MAX_UPLOAD_BYTES) return { error: "The file must be under 7 MB. Copy the sheet as values into a new workbook and upload that." };
      try {
        const ok = await save(await readWorkbook(Buffer.from(await file.arrayBuffer())));
        await addLog(`${job} uploaded`, true, 1);
        revalidatePath("/admin/activity");
        return { ok };
      } catch (e) {
        await addLog(`${job} rejected`, false, 0);
        revalidatePath("/admin/activity");
        return { error: `${sanitizeUploadFileName(file.name)}: ${(e as Error).message}` };
      }
    });
  } catch (e) {
    return guardFailure(e);
  }
}

const refuse = (errors: string[]) => {
  if (errors.length) throw new Error(`${errors.slice(0, 5).join(" ")}${errors.length > 5 ? ` (and ${errors.length - 5} more)` : ""}`);
};

/** Customerwise Sales - Rebate/Progressive Rebate pivot; the period comes from the dates inside the file. */
export async function uploadCustomerRebate(_: TradingReportUploadState, f: FormData): Promise<TradingReportUploadState> {
  let admin: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    admin = await requireAdmin("upload");
  } catch (e) {
    return guardFailure(e);
  }
  return uploadWorkbook(admin.email, f, "Customer rebate", async (workbook) => {
    const { periodFrom, periodTo, rows, errors } = parseCustomerRebate(gridFromWorkbook(workbook));
    refuse(errors);
    const n = await saveCustomerRebate(periodFrom!, periodTo!, rows); // parse errors above guarantee both dates exist
    updateTag(CUSTOMER_REBATE_CACHE_TAG);
    return `Saved ${n} rebate lines for ${periodFrom} to ${periodTo}.`;
  });
}

/** Sales expense pivot workbook (customer and ledger sheets); the month is typed in the form because the pivot carries no date. */
export async function uploadSalesExpense(_: TradingReportUploadState, f: FormData): Promise<TradingReportUploadState> {
  let admin: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    admin = await requireAdmin("upload");
  } catch (e) {
    return guardFailure(e);
  }
  return uploadWorkbook(admin.email, f, "Sales expense", async (workbook) => {
    const month = String(f.get("month") ?? "");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > new Date().toISOString().slice(0, 7)) throw new Error("Choose the month of the report (not in the future).");
    const { rows, errors } = parseSalesExpense(sheetsFromWorkbook(workbook));
    refuse(errors);
    const n = await saveSalesExpense(`${month}-01`, rows);
    updateTag(SALES_EXPENSE_CACHE_TAG);
    return `Saved ${n} expense lines for ${month}.`;
  });
}
