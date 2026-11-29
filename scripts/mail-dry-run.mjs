// Dry run: reads the reports mailbox and shows which attachment the existing importers can read.
// Writes nothing: no database, no files. Run: node --env-file=.env.local scripts/mail-dry-run.mjs
import { downloadAttachment, listAttachments } from "../lib/mail-graph.ts";
import { mailSkipReason } from "../lib/mail-skip.ts";
import { MAX_UPLOAD_BYTES, readWorkbook, sheetsFromWorkbook } from "../lib/company-template.ts";
import { parseBankPosition, pickBankPositionSheet } from "../lib/bank-position.ts";
import { controlFromWorkbook } from "../lib/fmcg-control.ts";
import { balancesFromWorkbook } from "../lib/fmcg-balances.ts";
import { mastersFromWorkbook } from "../lib/fmcg-masters.ts";
import { groupDailyFromWorkbook } from "../lib/group-daily-sales.ts";
import { tenanciesFromWorkbook } from "../lib/tenancy.ts";
import { dailyFromWorkbook, unitsFromWorkbook } from "../lib/report-parsers.ts";

// Each reader returns a short summary when the file has its layout, or null when it does not.
const readers = [
  ["bank position", (wb) => {
    const picked = pickBankPositionSheet(sheetsFromWorkbook(wb));
    if (!picked) return null;
    const { asOf, rows, errors } = parseBankPosition(picked.sheet.grid);
    return errors.length || !asOf ? null : `${rows.length} rows as of ${asOf}`;
  }],
  ["consignment / variance / expiry", (wb) => {
    const control = controlFromWorkbook(wb);
    return control.rowsRead ? `${control.consignments.length} consignment, ${control.variances.length} variance, ${control.expiry.length} expiry` : null;
  }],
  ["stock", (wb, name) => {
    const stock = balancesFromWorkbook(wb, name);
    return stock.rowsRead ? `${stock.stock.length} stock rows for ${stock.stockDate}` : null;
  }],
  ["reference data / targets", (wb) => {
    const masters = mastersFromWorkbook(wb);
    return masters.rowsRead ? `${masters.salesmen.length} salesmen, ${masters.customers.length} customers, ${masters.items.length} items, ${masters.assignments.length} targets` : null;
  }],
  ["group daily", (wb) => {
    const { rows } = groupDailyFromWorkbook(wb, new Date().getFullYear());
    return rows.length ? `${rows.length} rows` : null;
  }],
  ["tenancy", (wb) => {
    const { sheets } = tenanciesFromWorkbook(wb);
    const units = sheets.reduce((total, sheet) => total + sheet.rows.length, 0);
    return units ? `${units} units on ${sheets.length} sheets` : null;
  }],
  ["hotel daily sales", (wb) => {
    const rows = dailyFromWorkbook(wb);
    return rows.length ? `${rows.length} daily rows` : null;
  }],
  ["unit types", (wb) => {
    const rows = unitsFromWorkbook(wb);
    return rows.length ? `${rows.length} figures` : null;
  }],
];

for (const attachment of await listAttachments()) {
  const label = `${attachment.received.slice(0, 10)} ${attachment.sender} | ${attachment.name}`;
  const skip = mailSkipReason(attachment.name, attachment.size, MAX_UPLOAD_BYTES);
  if (skip) {
    if (skip !== "image") console.log(`SKIP  ${label} (${skip})`);
    continue;
  }
  let workbook;
  try {
    workbook = await readWorkbook(await downloadAttachment(attachment));
  } catch (error) {
    console.log(`FAIL  ${label} (${error.message})`);
    continue;
  }
  const matches = [];
  for (const [kind, read] of readers) {
    try {
      const summary = read(workbook, attachment.name);
      if (summary) matches.push(`${kind}: ${summary}`);
    } catch { /* not this layout */ }
  }
  console.log(`${matches.length ? "READ " : "NONE "} ${label}${matches.length ? ` -> ${matches.join(" ; ")}` : " (no existing importer matches)"}`);
}
