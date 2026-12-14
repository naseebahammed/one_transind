import { listBranches } from "@/lib/branches";
import { listCompanies } from "@/lib/companies";
import { recordRejected, type Upload } from "@/lib/company-figures";
import { MAX_UPLOAD_BYTES } from "@/lib/company-template";
import { addLog, q, q1 } from "@/lib/db";
import { downloadAttachment, listAttachments, markMessageRead } from "@/lib/mail-graph";
import { pickCompany, rulesFor } from "@/lib/mail-rules";
import { fullyLoadedMessages, isTransientMailError, mailSkipReason } from "@/lib/mail-skip";
import { legacyXlsToXlsx } from "@/lib/pos-file";
import { loadSalonPdf } from "@/lib/pos-pdf-load";
import { loadFleetExpenseFile } from "@/lib/fleet-expense-records";
import { loadReportFile, refresh } from "@/lib/report-load";
import { loadSalesReport, SALES_REPORT_TYPES } from "@/lib/sales-report-load";
import { inspectWorkbookArchive, sanitizeUploadFileName } from "@/lib/upload-security";

export type MailImportLine = { received: string; sender: string; file: string; rule: string; status: "would load" | "would fail" | "loaded" | "failed" | "already done" | "no rule" | "skipped" | "would mark read" | "marked read" | "mark failed"; note: string };

/** Reads the newest mails and loads each attachment that has a rule. With apply false it only reports what it would do and writes nothing. */
export async function runMailImport(apply: boolean): Promise<MailImportLine[]> {
  const lines: MailImportLine[] = [];
  const outcomes: { messageId: string; loaded: boolean }[] = []; // one per attachment and rule, to decide which mails are fully loaded
  // Oldest first: a loader replaces what is on file for its month or day, so the newest mail must be loaded last.
  const attachments = (await listAttachments(apply ? 100 : 50, apply)).sort((a, b) => a.received.localeCompare(b.received));
  for (const attachment of attachments) {
    // An old-format .xls is tried only when a rule names it; it is converted to .xlsx once downloaded.
    // A PDF is tried the same way, only when a rule names it.
    const ruled = rulesFor(attachment.name, attachment.sender, attachment.subject).length > 0;
    const legacy = ruled && /\.xls$/i.test(attachment.name);
    const skip = mailSkipReason(ruled ? attachment.name.replace(/\.(xls|pdf)$/i, ".xlsx") : attachment.name, attachment.size, MAX_UPLOAD_BYTES);
    const base = { received: attachment.received, sender: attachment.sender, file: attachment.name };
    if (skip) {
      // Old-format .xls files are the POS reports mailed beside the deposit book; they don't keep a mail unread.
      if (skip !== "image" && !/\.xls$/i.test(attachment.name)) { lines.push({ ...base, rule: "", status: "skipped", note: skip }); outcomes.push({ messageId: attachment.messageId, loaded: false }); }
      continue;
    }
    const rules = rulesFor(attachment.name, attachment.sender, attachment.subject);
    if (!rules.length) {
      lines.push({ ...base, rule: "", status: "no rule", note: "" });
      outcomes.push({ messageId: attachment.messageId, loaded: false });
      continue;
    }
    let file: Buffer | null = null;
    for (const rule of rules) {
      const line = (status: MailImportLine["status"], note = "") => lines.push({ ...base, rule: rule.name, status, note });
      const done = await q1<{ ok: boolean; note: string }>("SELECT ok, note FROM app.mail_imports WHERE message_id=$1 AND attachment_id=$2 AND rule=$3", [attachment.messageId, attachment.attachmentId, rule.name]);
      if (done) { line("already done", done.ok ? "" : `failed earlier: ${done.note} (delete its app.mail_imports row to retry)`); outcomes.push({ messageId: attachment.messageId, loaded: done.ok }); continue; }
      if (!apply) {
        const picked = pickCompany(rule, await listCompanies("", rule.company.sector));
        if ("error" in picked) line("would fail", picked.error);
        else line("would load", `into ${picked.company.name}`);
        outcomes.push({ messageId: attachment.messageId, loaded: false });
        continue;
      }
      const record = (ok: boolean, note: string) => q("INSERT INTO app.mail_imports(message_id, attachment_id, rule, file_name, ok, note) VALUES($1,$2,$3,$4,$5,$6)", [attachment.messageId, attachment.attachmentId, rule.name, attachment.name, ok, note]);
      try {
        file ??= legacy ? legacyXlsToXlsx(await downloadAttachment(attachment)) : await downloadAttachment(attachment);
        const archive = rule.type === "salon_pdf" ? (file.subarray(0, 5).toString() === "%PDF-" ? { ok: true as const, mimeType: "application/pdf" } : { ok: false as const, error: "Not a PDF file." }) : inspectWorkbookArchive(file);
        if (!archive.ok) throw new Error(archive.error);
        const picked = pickCompany(rule, await listCompanies("", rule.company.sector));
        if ("error" in picked) throw new Error(picked.error);
        let branchId: number | null = null;
        if (rule.branch) {
          const branches = (await listBranches(picked.company.id)).filter((b) => rule.branch!.test(b.name));
          if (branches.length !== 1) throw new Error(`${branches.length} branches of ${picked.company.name} match "${rule.name}".`);
          branchId = branches[0].id;
        }
        const upload: Upload = { companyId: picked.company.id, section: rule.type, name: sanitizeUploadFileName(attachment.name), type: archive.mimeType, buf: file, branchId, uploadedBy: "mail import" };
        try {
          const { rows, ok } = rule.type === "salon_pdf"
            ? await loadSalonPdf(upload)
            : rule.type === "fleet_expense"
              ? await loadFleetExpenseFile(file)
              : SALES_REPORT_TYPES.includes(rule.type)
                ? await loadSalesReport(rule.type, file)
                : await loadReportFile(rule.type, picked.company, upload, new Date().getFullYear());
          await addLog(`Mail import: ${rule.name} (${upload.name})`, true, rows);
          await record(true, ok);
          line("loaded", ok);
          outcomes.push({ messageId: attachment.messageId, loaded: true });
        } catch (error) {
          if (!isTransientMailError(error)) await recordRejected(upload, (error as Error).message);
          throw error;
        }
      } catch (error) {
        if (isTransientMailError(error)) { // nothing is recorded, so the next run (the 5-minute timer or the API) retries it
          line("failed", `${(error as Error).message}: network problem, will retry on the next run`);
          outcomes.push({ messageId: attachment.messageId, loaded: false });
          continue;
        }
        await addLog(`Mail import rejected: ${rule.name} (${attachment.name})`, false, 0);
        await record(false, (error as Error).message);
        line("failed", (error as Error).message);
        outcomes.push({ messageId: attachment.messageId, loaded: false });
      }
    }
  }
  if (apply) refresh(true);
  // Mails that are fully loaded and still unread become read; the others stay unread.
  const unread = new Map(attachments.filter((a) => !a.isRead).map((a) => [a.messageId, a]));
  for (const id of fullyLoadedMessages(outcomes)) {
    const mail = unread.get(id);
    if (!mail) continue;
    const base = { received: mail.received, sender: mail.sender, file: mail.subject, rule: "" };
    if (!apply) { lines.push({ ...base, status: "would mark read", note: "" }); continue; }
    try {
      await markMessageRead(id);
      lines.push({ ...base, status: "marked read", note: "" });
    } catch (error) {
      lines.push({ ...base, status: "mark failed", note: (error as Error).message });
    }
  }
  return lines;
}
