import { extractText, getDocumentProxy } from "unpdf";
import { importReceiptDays, type Upload } from "@/lib/company-figures";
import { salonPdfDay } from "./pos-pdf.ts";

/** Saves the one day in a salon POS PDF for the upload's branch; the rest of that month stays as it is. */
export async function loadSalonPdf(u: Upload) {
  if (!u.branchId) throw new Error("No branch to save the takings to.");
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(u.buf)), { mergePages: true });
  const day = salonPdfDay(text);
  if ("error" in day) throw new Error(day.error);
  await importReceiptDays({ ...u, section: "receipts", branchId: u.branchId }, day.rows, { rowsRead: day.rows.length, controlTotal: day.total, issues: [] });
  return { rows: day.rows.length, ok: `Loaded ${day.date}: ${day.total} QAR.` };
}
