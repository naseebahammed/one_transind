import { listCompanies } from "@/lib/companies";
import { recordRejected, type Upload } from "@/lib/company-figures";
import { MAX_UPLOAD_BYTES } from "@/lib/company-template";
import { addLog, q, q1 } from "@/lib/db";
import { downloadAttachment, listAttachments } from "@/lib/mail-graph";
import { pickCompany, rulesFor } from "@/lib/mail-rules";
import { mailSkipReason } from "@/lib/mail-skip";
import { loadReportFile, refresh } from "@/lib/report-load";
import { loadSalesReport, SALES_REPORT_TYPES } from "@/lib/sales-report-load";
import { inspectWorkbookArchive, sanitizeUploadFileName } from "@/lib/upload-security";

export type MailImportLine = { received: string; sender: string; file: string; rule: string; status: "would load" | "would fail" | "loaded" | "failed" | "already done" | "no rule" | "skipped"; note: string };

/** Reads the newest mails and loads each attachment that has a rule. With apply false it only reports what it would do and writes nothing. */
export async function runMailImport(apply: boolean): Promise<MailImportLine[]> {
  const lines: MailImportLine[] = [];
  // Oldest first: a loader replaces what is on file for its month or day, so the newest mail must be loaded last.
  const attachments = (await listAttachments()).sort((a, b) => a.received.localeCompare(b.received));
  for (const attachment of attachments) {
    const skip = mailSkipReason(attachment.name, attachment.size, MAX_UPLOAD_BYTES);
    const base = { received: attachment.received, sender: attachment.sender, file: attachment.name };
    if (skip) {
      if (skip !== "image") lines.push({ ...base, rule: "", status: "skipped", note: skip });
      continue;
    }
    const rules = rulesFor(attachment.name, attachment.sender);
    if (!rules.length) {
      lines.push({ ...base, rule: "", status: "no rule", note: "" });
      continue;
    }
    let file: Buffer | null = null;
    for (const rule of rules) {
      const line = (status: MailImportLine["status"], note = "") => lines.push({ ...base, rule: rule.name, status, note });
      const done = await q1<{ ok: boolean; note: string }>("SELECT ok, note FROM app.mail_imports WHERE message_id=$1 AND attachment_id=$2 AND rule=$3", [attachment.messageId, attachment.attachmentId, rule.name]);
      if (done) { line("already done", done.ok ? "" : `failed earlier: ${done.note} (delete its app.mail_imports row to retry)`); continue; }
      if (!apply) {
        const picked = pickCompany(rule, await listCompanies("", rule.company.sector));
        if ("error" in picked) line("would fail", picked.error);
        else line("would load", `into ${picked.company.name}`);
        continue;
      }
      const record = (ok: boolean, note: string) => q("INSERT INTO app.mail_imports(message_id, attachment_id, rule, file_name, ok, note) VALUES($1,$2,$3,$4,$5,$6)", [attachment.messageId, attachment.attachmentId, rule.name, attachment.name, ok, note]);
      try {
        file ??= await downloadAttachment(attachment);
        const archive = inspectWorkbookArchive(file);
        if (!archive.ok) throw new Error(archive.error);
        const picked = pickCompany(rule, await listCompanies("", rule.company.sector));
        if ("error" in picked) throw new Error(picked.error);
        const upload: Upload = { companyId: picked.company.id, section: rule.type, name: sanitizeUploadFileName(attachment.name), type: archive.mimeType, buf: file, branchId: null, uploadedBy: "mail import" };
        try {
          const { rows, ok } = SALES_REPORT_TYPES.includes(rule.type) ? await loadSalesReport(rule.type, file) : await loadReportFile(rule.type, picked.company, upload, new Date().getFullYear());
          await addLog(`Mail import: ${rule.name} (${upload.name})`, true, rows);
          await record(true, ok);
          line("loaded", ok);
        } catch (error) {
          await recordRejected(upload, (error as Error).message);
          throw error;
        }
      } catch (error) {
        await addLog(`Mail import rejected: ${rule.name} (${attachment.name})`, false, 0);
        await record(false, (error as Error).message);
        line("failed", (error as Error).message);
      }
    }
  }
  if (apply) refresh(true);
  return lines;
}
