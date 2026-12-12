"use server";
import { revalidatePath, updateTag } from "next/cache";
import { readWorkbook, sheetsFromWorkbook, MAX_UPLOAD_BYTES } from "@/lib/company-template";
import { addLog } from "@/lib/db";
import { GuardError, requireAdmin, withUploadSlot } from "@/lib/guard";
import { parseBankPosition, pickBankPositionSheet } from "@/lib/bank-position";
import { BANK_POSITION_CACHE_TAG, saveBankPosition } from "@/lib/bank-position-records";
import { MAX_XLSX_ENTRIES_BANK_POSITION, sanitizeUploadFileName } from "@/lib/upload-security";

export type BankPositionUploadState = { error?: string; ok?: string };

/** Reads the Bank Position sheet (the date comes from the sheet itself). Any bad row refuses the file; rows already on file for that date are replaced. */
export async function uploadBankPosition(_: BankPositionUploadState, f: FormData): Promise<BankPositionUploadState> {
  let admin: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    admin = await requireAdmin("upload");
  } catch (e) {
    if (e instanceof GuardError) return { error: e.message };
    throw e;
  }
  try {
    return await withUploadSlot(admin.email, async () => {
      const file = f.get("file");
      if (!(file instanceof File) || !file.size) return { error: "Choose the bank position .xlsx file." };
      if (file.size > MAX_UPLOAD_BYTES) return { error: "The file must be under 7 MB." };
      try {
        const picked = pickBankPositionSheet(sheetsFromWorkbook(await readWorkbook(Buffer.from(await file.arrayBuffer()), MAX_XLSX_ENTRIES_BANK_POSITION)));
        if (!picked) throw new Error("No sheet with a dated 'BANK POSITION AS OF' heading was found. Copy that sheet (as values) into a new workbook and upload that.");
        const parsed = parseBankPosition(picked.sheet.grid);
        const typed = String(f.get("asOf") ?? "");
        if (typed && !/^\d{4}-\d{2}-\d{2}$/.test(typed)) throw new Error("The as-of date must be a valid date.");
        const asOf = typed || parsed.asOf; // a typed date wins over the sheet heading
        const { rows, errors } = parsed;
        if (errors.length || !asOf) throw new Error(`${sanitizeUploadFileName(file.name)}: ${errors.slice(0, 5).join(" ")}${errors.length > 5 ? ` (and ${errors.length - 5} more)` : ""}`);
        const n = await saveBankPosition(asOf, rows);
        await addLog("Bank position uploaded", true, n);
        updateTag(BANK_POSITION_CACHE_TAG);
        revalidatePath("/finance/banks"); revalidatePath("/admin/activity");
        return { ok: `Saved ${n} facility rows as of ${asOf}.` };
      } catch (e) {
        await addLog("Bank position rejected", false, 0);
        revalidatePath("/admin/activity");
        return { error: (e as Error).message };
      }
    });
  } catch (e) {
    if (e instanceof GuardError) return { error: e.message };
    throw e;
  }
}
