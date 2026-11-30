// Reads the text of a salon POS "Totals and Sales Tax" PDF (Pavati) into one day of takings.
// Same lines as the other branches' deposit books: cash sales, check and credit card sales.
const LINE: Record<string, string> = { cash: "cash sales", check: "check", visa: "credit card sales", "master card": "credit card sales", "american express": "credit card sales", discover: "credit card sales" };
const amount = (text: string) => Number(text.replace(/,/g, ""));
const round2 = (value: number) => Math.round(value * 100) / 100;

export function salonPdfDay(text: string): { date: string; rows: { date: string; line: string; value: number }[]; total: number } | { error: string } {
  const day = /Totals and Sales Tax for (\d{2})\/(\d{2})\/(\d{4})/.exec(text); // DD/MM/YYYY
  const total = /^Total\s+QAR([\d,.]+)/m.exec(text);
  const payments = /^Payment\r?\n[^\n]*\n([\s\S]*?)^Employee Details/m.exec(text);
  if (!day || !total || !payments) return { error: "This PDF is not a Totals and Sales Tax report." };
  const date = `${day[3]}-${day[2]}-${day[1]}`;
  const byLine = new Map<string, number>();
  for (const row of payments[1].split(/\r?\n/)) {
    // Columns are In, Out, Net; the Arabic labels are dropped ("Cash" and the Arabic "Cash" are one payment type).
    const match = /^(.*?)\s*QAR[\d,.]+\s+QAR[\d,.]+\s+(-?)QAR([\d,.]+)\s*$/.exec(row);
    if (!match) continue;
    const net = (match[2] ? -1 : 1) * amount(match[3]);
    if (net === 0) continue;
    const name = match[1].replace(/[^\x20-\x7e]/g, "").trim().toLowerCase().replace(/^mastercard$/, "master card");
    const line = LINE[name];
    if (!line) return { error: `Unknown payment type "${name}" on ${date}; add it to lib/pos-pdf.ts.` };
    byLine.set(line, (byLine.get(line) ?? 0) + net);
  }
  const rows = [...byLine].map(([line, value]) => ({ date, line, value: round2(value) }));
  const sum = round2(rows.reduce((all, row) => all + row.value, 0));
  if (Math.abs(sum - amount(total[1])) > 0.01) return { error: `${date}: the payments add up to ${sum} but the report total is ${amount(total[1])}.` };
  return { date, rows, total: amount(total[1]) };
}
