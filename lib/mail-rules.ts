import { SECTOR } from "./org.ts";

// Which importer reads which mailed report. A file matching several rules is loaded once per rule.
// shortcut: rules live in code, not in a table; move them to an admin page when they change more than a few times a year.
export type MailRule = {
  name: string;
  type: string; // an upload type of app/admin/al-manzil (loadReportFile) or one of SALES_REPORT_TYPES (loadSalesReport)
  file: RegExp;
  subject?: RegExp; // also accepts any .xlsx attachment of a mail whose subject matches, when the file name does not
  sender?: RegExp;
  company: { sector: string; name?: RegExp };
  branch?: RegExp; // for per-branch reports (daily sales deposit): the one branch of the company the file belongs to
};

const onetwentyResidence = /@onetwentyresidence\.com\.qa$/i;
const longAndShortStay = /long\s*&?\s*short\s*stay/i;
const trading = { sector: SECTOR.trading };

export const MAIL_RULES: readonly MailRule[] = [
  { name: "120 Al Sadd daily sales", type: "daily", sender: onetwentyResidence, file: longAndShortStay, company: { sector: SECTOR.realEstate, name: /120|one\s*twenty/i } },
  { name: "120 Al Sadd unit types", type: "units", sender: onetwentyResidence, file: /1\s*bhk.*2\s*bhk/i, company: { sector: SECTOR.realEstate, name: /120|one\s*twenty/i } },
  { name: "Al Manzil daily sales", type: "daily", sender: /@almanzilsuites\.com\.qa$/i, file: longAndShortStay, company: { sector: SECTOR.realEstate, name: /manzil/i } },
  { name: "Tenancy and occupancy", type: "tenancy", sender: /^ansil@/i, file: /^[a-z]+\s+\d{4}\.xlsx$/i, company: { sector: SECTOR.realEstate, name: /balasem gardens 1$/i } }, // only labels the upload; the loader matches each sheet to its own company
  { name: "Consignment", type: "balances", file: /consignment/i, company: trading },
  { name: "Stock report", type: "balances", file: /stock report/i, company: trading },
  { name: "Item reference data", type: "masters", file: /stock report/i, company: trading },
  { name: "Market audit", type: "masters", file: /market audit/i, company: trading },
  { name: "Brand wise sales", type: "brand_wise", file: /brand wise/i, company: trading },
  { name: "Manager report", type: "manager_report", file: /manager report/i, company: trading },
  { name: "Manager target tracking", type: "manager_tracking", file: /manger target tracking|manager target tracking/i, company: trading },
  // The Westbay book's file name has no branch, only "Mr Shawarma l Daily Sales Deposit"; the loader also checks the title inside the workbook against the branch.
  { name: "Deposit: Mr. Shawarma Bin Omran", type: "receipts", file: /mr\s*shawarma\s*bin omran.*daily sales deposit/i, company: { sector: SECTOR.foodBeverage, name: /^mr\.?\s*shawarma$/i }, branch: /^bin omran$/i },
  { name: "Deposit: Mr. Shawarma Westbay", type: "receipts", file: /^\d+\s*mr\s*shawarma\s*l\s*daily sales deposit/i, subject: /qatar\s*sports\s*club\s*daily\s*sales/i, company: { sector: SECTOR.foodBeverage, name: /^mr\.?\s*shawarma$/i }, branch: /^qatar sports club$/i },
  { name: "Deposit: Mr. Shawarma Gharafa", type: "receipts", file: /msg new mr\s*shawarma.*daily sales deposit/i, company: { sector: SECTOR.foodBeverage, name: /^mr\.?\s*shawarma$/i }, branch: /^gharafa$/i },
  { name: "Deposit: Mr. Shawarma Abu Hamour", type: "receipts", file: /ms abu hamour.*daily sales deposit/i, company: { sector: SECTOR.foodBeverage, name: /^mr\.?\s*shawarma$/i }, branch: /^abu hamour$/i },
  { name: "Deposit: Burger Stop Gharafa", type: "receipts", file: /msg burger stop.*daily sales deposit/i, company: { sector: SECTOR.foodBeverage, name: /^burger\s*stop$/i }, branch: /^gharafa$/i },
  { name: "Deposit: Mr. Shawarma Musherib", type: "receipts", file: /mr\s*shawarma\s*musherib.*daily sales deposit/i, company: { sector: SECTOR.foodBeverage, name: /^mr\.?\s*shawarma$/i }, branch: /^musherib$/i },
  { name: "Deposit: Burger Stop Musherib", type: "receipts", file: /burger\s*stop\s*musherib.*daily sales deposit/i, company: { sector: SECTOR.foodBeverage, name: /^burger\s*stop$/i }, branch: /^musherib$/i },
  { name: "Top Perfume monthly sales", type: "branch_blocks", sender: /^(naseeb|mohammed|tpwakra)@transindgroup\.com$/i, file: /top\s*perfume.*\.xlsx$/i, subject: /top\s*perfumes?\s*daily\s*sales/i, company: { sector: SECTOR.retail, name: /top\s*perfume/i } },
  // The file name and branch are guesses from the dsr test file: a wrong one fails safe (skipped, or "0 branches match"), it never loads into another branch.
  { name: "Dukan Food monthly sales", type: "dukan", sender: /^naseeb@transindgroup\.com$/i, file: /duk?h?an.*\.xlsx$/i, company: { sector: SECTOR.retail, name: /duk?h?an/i }, branch: /ummu?\s*salal/i },
  // Arrives as an old-format .xls (converted on load). The "-SUMMARY" copy has old dates and is not matched.
  { name: "Dukan Food deposit", type: "dukan", file: /^duk?h?an-total.*\.xls$/i, company: { sector: SECTOR.retail, name: /^dukhan foods$/i }, branch: /^ummusalal$/i },
  // One PDF per day from the salon's POS: it saves that day only.
  { name: "Pavati daily PDF", type: "salon_pdf", sender: /^pavati@/i, file: /^sales for.*\.pdf$/i, company: { sector: SECTOR.healthBeauty, name: /^pavati glamour lounge$/i }, branch: /^main$/i },
  { name: "Salesman targets", type: "masters", sender: /^shafi@/i, file: /^daily sales report/i, company: trading },
  { name: "Fleet expense report", type: "fleet_expense", sender: /^unnik@transindgroup\.com$/i, file: /(vehicle|fleet)\s*expense/i, company: trading },
];

export const rulesFor = (file: string, sender: string, subject = ""): MailRule[] =>
  MAIL_RULES.filter((rule) => (rule.file.test(file) || (!!rule.subject?.test(subject) && /\.xlsx$/i.test(file))) && (!rule.sender || rule.sender.test(sender)));

/** The one company a rule loads into; anything else (none or several) is an error so nothing lands in a guessed company. */
export function pickCompany<T extends { id: number; name: string }>(rule: MailRule, companies: readonly T[]): { company: T } | { error: string } {
  const found = companies.filter((company) => !rule.company.name || rule.company.name.test(company.name));
  if (found.length === 1) return { company: found[0] };
  return { error: found.length ? `${found.length} companies match "${rule.name}": ${found.map((c) => c.name).join(", ")}.` : `No ${rule.company.sector} company matches "${rule.name}".` };
}
