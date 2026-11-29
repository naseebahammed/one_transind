// Attachments the mail import never opens. Returns the reason, or null when the file may be tried.
export function mailSkipReason(name: string, size: number, maxBytes: number): string | null {
  if (/\.(png|jpe?g|gif)$/i.test(name)) return "image";
  if (!/\.xls[xm]$/i.test(name)) return "not an .xlsx file";
  // Owner decision 2026-11-08: this workbook only cross-checks the daily deposit books.
  if (/restaurant sales report/i.test(name)) return "cross-check only, never loaded";
  if (size > maxBytes) return `over the ${Math.round(maxBytes / 1024 / 1024)} MB upload limit`;
  return null;
}

/** Mails whose every attachment was loaded: one failed, skipped or rule-less attachment keeps the whole mail unread. */
export function fullyLoadedMessages(outcomes: { messageId: string; loaded: boolean }[]): string[] {
  const unhandled = new Set(outcomes.filter((o) => !o.loaded).map((o) => o.messageId));
  return [...new Set(outcomes.map((o) => o.messageId))].filter((id) => !unhandled.has(id));
}
