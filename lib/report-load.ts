import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { listAccounts } from "@/lib/accounts";
import { branchName, listBranches } from "@/lib/branches";
import { getCompany, listCompanies } from "@/lib/companies";
import { parseGrid, sectionName } from "@/lib/company-data";
import { importBalances, importCogs, importControl, importDaily, importFigures, importGroupDaily, importMasters, importReceipts, importTenancies, type Upload } from "@/lib/company-figures";
import { gridFromWorkbook, readWorkbook } from "@/lib/company-template";
import { capDailyAvailable, checkDaily, cogsForCompany, cogsFromWorkbook, dailyFromWorkbook, dukanFromWorkbook, matchAccounts, pnlFromWorkbook, receiptsFromWorkbook, unitsFromWorkbook } from "@/lib/report-parsers";
import { REPORTS_CACHE_TAG } from "@/lib/reports";
import { SALES_CACHE_TAG } from "@/lib/sales-targets";
import { POS_REPORTS_CACHE_TAG } from "@/lib/pos-reports-records";
import { branchBlocksFromWorkbook } from "@/lib/branch-blocks";
import { balancesFromWorkbook } from "@/lib/fmcg-balances";
import { controlFromWorkbook } from "@/lib/fmcg-control";
import { groupDailyFromWorkbook } from "@/lib/group-daily-sales";
import { mastersFromWorkbook } from "@/lib/fmcg-masters";
import { SECTOR } from "@/lib/org";
import { buildingKey, tenanciesFromWorkbook } from "@/lib/tenancy";
import { MONTHS } from "@/lib/format";
import { cogsFromYear, receiptsFromYear } from "@/lib/server-config";

// Moved unchanged from app/admin/al-manzil/actions.ts so the admin upload form and the mail import load files the same way.
export type Company = NonNullable<Awaited<ReturnType<typeof getCompany>>>;

export const REPORT_LABEL: Record<string, string> = { pnl: "P&L", daily: "Daily sales", units: "Unit types", sales: "Monthly sales", receipts: "Daily sales deposit", cogs: "COGS summary", dukan: "Dukan Food monthly sales", masters: "FMCG reference data", tenancy: "Tenancy and occupancy", balances: "FMCG stock and control reports", group_daily: "Group daily sales", branch_blocks: "Monthly sales by branch" };

/** Inside a Server Action updateTag works; a route handler (the mail import) may only use revalidateTag, so it passes inRoute. */
export function refresh(inRoute = false) {
  const expire = inRoute ? (tag: string) => revalidateTag(tag, { expire: 0 }) : updateTag;
  expire(REPORTS_CACHE_TAG);
  expire(SALES_CACHE_TAG);
  expire(POS_REPORTS_CACHE_TAG); // the POS page shows the mailed Dukan deposits
  for (const p of ["/admin/finance", "/admin/data-status", "/admin/activity", "/real-estate", "/real-estate/overview", "/real-estate/details", "/restaurants", "/finance", "/dashboard", "/health-beauty", "/retail", "/retail/pos", "/sales", "/logistics", "/logistics/fleet-expenses"]) revalidatePath(p);
  revalidatePath("/admin", "layout");
}
const monthNames = (rows: { year: number; month: number }[]) => [...new Set(rows.map((r) => `${MONTHS[r.month]} ${r.year}`))].join(", ");

/** Parses and saves one file; returns the success message. Throwing rejects the file: nothing is saved except the record of the attempt. */
export async function loadReportFile(type: string, company: Company, u: Upload, formYear: number) {
  const wb = await readWorkbook(u.buf);
  const loadFromYear = receiptsFromYear();
  if (type === "pnl") {
    const parsed = pnlFromWorkbook(wb, formYear);
    if ("error" in parsed) throw new Error(parsed.error);
    const matched = matchAccounts(parsed.rows, await listAccounts());
    if ("error" in matched) throw new Error(matched.error);
    await importFigures(u, matched.rows);
    return { rows: matched.rows.length, ok: `Loaded ${matched.rows.length} figure${matched.rows.length > 1 ? "s" : ""} for ${monthNames(matched.rows)}.` };
  }
  if (type === "receipts") {
    if (!u.branchId) throw new Error("Pick the branch in the \"Data for\" row first.");
    const { title, rows, issues, rowsRead, controlTotal } = receiptsFromWorkbook(wb, loadFromYear);
    if (!rows.length) throw new Error("No dated rows found - is this the Daily Sales Deposit layout?");
    const branch = (await listBranches(company.id)).find((b) => b.id === u.branchId);
    const name = branch?.name ?? await branchName(u.branchId);
    const known = [name, ...(branch?.aliases ?? [])].map((n) => n.toLowerCase());
    if (!known.some((n) => title.toLowerCase().includes(n))) throw new Error(`This file is headed "${title}", not ${name}. Pick the right branch or file.`);
    await importReceipts({ ...u, branchId: u.branchId }, rows, { rowsRead, controlTotal, issues });
    const days = [...new Set(rows.map((r) => r.date))].sort();
    const review = issues.length ? ` ${issues.length} to check, first: ${issues[0].sheet} row ${issues[0].row}: ${issues[0].reason}` : "";
    return { rows: rows.length, ok: `Loaded ${days.length} days for ${name}, ${days[0]} to ${days.at(-1)}.${review}` };
  }
  if (type === "branch_blocks") {
    const parsed = branchBlocksFromWorkbook(wb, loadFromYear);
    if (!parsed) throw new Error("No dated rows found - is this the monthly sales by branch layout (branch names in row 2, channels in row 3, dates in column A)?");
    const branches = await listBranches(company.id);
    const matched = parsed.branches.map((b) => ({ ...b, found: branches.filter((x) => [x.name, ...(x.aliases ?? [])].some((n) => n.toLowerCase() === b.name.toLowerCase())) }));
    const unmatched = matched.filter((b) => b.found.length !== 1);
    if (unmatched.length) throw new Error(`${company.name} has no single branch named ${unmatched.map((b) => `"${b.name}"`).join(", ")}. Add the branch or an alias first.`); // checked before saving anything
    // shortcut: one transaction per branch, so a failure part way leaves the earlier branches loaded; upload again to fix.
    for (const [index, b] of matched.entries()) await importReceipts({ ...u, section: "receipts", branchId: b.found[0].id }, b.rows, { rowsRead: parsed.rowsRead, controlTotal: null, issues: index === 0 ? parsed.issues : [] });
    const days = [...new Set(matched.flatMap((b) => b.rows.map((r) => r.date)))].sort();
    return { rows: parsed.rowsRead, ok: `Loaded ${days.length} days for ${matched.map((b) => b.name).join(", ")}, ${days[0]} to ${days.at(-1)}.${parsed.issues.length ? ` ${parsed.issues.length} to check, first: ${parsed.issues[0].reason}` : ""}` };
  }
  if (type === "dukan") {
    if (!u.branchId) throw new Error("Pick the branch in the \"Data for\" row first.");
    const { rows, issues, rowsRead, controlTotal } = dukanFromWorkbook(wb, loadFromYear);
    if (!rows.length) throw new Error(`No figures from ${loadFromYear} onward. Upload DUKAN-TOTAL, not the summary copy with the old dates.`);
    await importReceipts({ ...u, section: "receipts", branchId: u.branchId }, rows, { rowsRead, controlTotal, issues });
    const days = [...new Set(rows.map((r) => r.date))].sort();
    const review = issues.length ? ` ${issues.length} to check, first: ${issues[0].sheet} row ${issues[0].row}: ${issues[0].reason}` : "";
    return { rows: rows.length, ok: `Loaded ${days.length} days, ${days[0]} to ${days.at(-1)}.${review}` };
  }
  if (type === "balances") {
    const control = controlFromWorkbook(wb);
    if (control.rowsRead) {
      await importControl(u, control);
      const what = [control.consignments.length && `${control.consignments.length} consignment lines`, control.expiry.length && `${control.expiry.length} expiry rows for ${control.expiryReport}, ${control.expiryDate}`].filter(Boolean).join(", ");
      return { rows: control.rowsRead, ok: `Loaded ${what}.${control.issues.length ? ` ${control.issues.length} to check, first: ${control.issues[0].reason}` : ""}` };
    }
    const b = balancesFromWorkbook(wb, u.name);
    if (!b.rowsRead) throw new Error("No stock rows found. Upload the Stock Report workbook (TC outstanding now comes straight from the database).");
    await importBalances(u, b);
    return { rows: b.rowsRead, ok: `Loaded ${b.stock.length} stock rows for ${b.stockDate}.${b.issues.length ? ` ${b.issues.length} to check, first: ${b.issues[0].reason}` : ""}` };
  }
  if (type === "group_daily") {
    const { rows, issues } = groupDailyFromWorkbook(wb, loadFromYear);
    if (!rows.length) throw new Error(`No figures from ${loadFromYear} onward. Upload the Transind Group Daily Sales Report, with the Date heading and the segment names above it.`);
    await importGroupDaily(u, rows, issues);
    const days = [...new Set(rows.map((r) => r.date))].sort();
    return { rows: rows.length, ok: `Loaded ${days.length} days, ${days[0]} to ${days.at(-1)}.${issues.length ? ` ${issues.length} to check, first: ${issues[0].sheet} row ${issues[0].row}: ${issues[0].reason}` : ""}` };
  }
  if (type === "tenancy") {
    const { sheets, issues } = tenanciesFromWorkbook(wb);
    const companies = await listCompanies("", SECTOR.realEstate);
    const matched = sheets.map((s) => ({ s, company: companies.find((c) => buildingKey(c.name) === buildingKey(s.sheet)) }));
    const groups = matched.flatMap(({ s, company }) => (company ? [{ companyId: company.id, name: company.name, rows: s.rows }] : []));
    if (!groups.length) throw new Error("No sheet matches a real estate company. Name each sheet like the company (BALASEM 1 for Balasem Gardens 1).");
    const rowsRead = groups.reduce((n, g) => n + g.rows.length, 0);
    await importTenancies(u, groups, { rowsRead, controlTotal: null, issues });
    const skipped = matched.filter((m) => !m.company).map((m) => m.s.sheet);
    return { rows: rowsRead, ok: `Loaded ${rowsRead} units for ${groups.map((g) => g.name).join(", ")}.${skipped.length ? ` No company for sheet ${skipped.join(", ")}.` : ""}${issues.length ? ` ${issues.length} to check, first: ${issues[0].reason}` : ""}` };
  }
  if (type === "masters") {
    const m = mastersFromWorkbook(wb);
    if (!m.rowsRead) throw new Error("No reference sheets found. Upload the Market Audit, Stock Report or Daily Sales Report workbook.");
    await importMasters(u, m);
    const parts = [[m.salesmen.length, "salesmen"], [m.customers.length, "customers"], [m.items.length, "items"], [m.assignments.length, `targets for ${m.period?.slice(0, 7)}`]].filter(([n]) => n).map(([n, what]) => `${n} ${what}`);
    return { rows: m.rowsRead, ok: `Loaded ${parts.join(", ")}.${m.issues.length ? ` ${m.issues.length} to check, first: ${m.issues[0].reason}` : ""}` };
  }
  if (type === "cogs") {
    const parsed = cogsFromWorkbook(wb, cogsFromYear());
    const { rows, issues } = cogsForCompany(parsed.rows, company.name, await listBranches(company.id), company.aliases);
    if (!rows.length) throw new Error(`This file has no COGS columns for ${company.name}.`);
    await importCogs(u, rows, [...parsed.issues, ...issues]);
    const heldBack = issues.length ? ` ${issues.map((x) => x.reason).join(" ")}` : "";
    return { rows: rows.length, ok: `Loaded ${rows.length} COGS figures for ${monthNames(rows)}.${heldBack}` };
  }
  if (type === "daily") {
    const rows = dailyFromWorkbook(wb);
    if (!rows.length) throw new Error("No dated rows found - is this the monthly sales report layout?");
    const capped = capDailyAvailable(rows, company.total_rooms);
    const bad = checkDaily(rows, company.total_rooms);
    if (bad) throw new Error(bad);
    await importDaily(u, rows);
    return { rows: rows.length, ok: `Loaded ${rows.length} daily rows.${capped ? ` Capped Rms/Avl. to ${company.total_rooms} on ${capped} day${capped > 1 ? "s" : ""}.` : ""}` };
  }
  if (type === "units") {
    const rows = unitsFromWorkbook(wb);
    if (!rows.length) throw new Error("No unit-type rows found - is this the 1 BHK / 2 BHK sales report layout?");
    await importFigures(u, rows.map((r) => ({ ...r, main: "UNITS" })));
    return { rows: rows.length, ok: `Loaded ${rows.length} unit-type figures for ${monthNames(rows)}.` };
  }
  // Monthly sales template for companies with no stay report (Pavati, Top Perfume). A hotel's grid already has revenue lines, so a Sales line would double count.
  if (company.sector === SECTOR.realEstate) throw new Error("Real estate sales come from the daily report.");
  const grid = gridFromWorkbook(wb);
  const year = Number(String(grid[0]?.[0] ?? "").match(/(\d{4})\s*$/)?.[1]);
  if (!year) throw new Error(`This file is not a ${sectionName("sales")} template. Download one and try again.`);
  const parsed = parseGrid("sales", grid, { company: company.name, year }, new Date());
  if ("error" in parsed) throw new Error(parsed.error);
  await importFigures(u, parsed.figures.map((x) => ({ ...x, main: "REVENUE" })));
  return { rows: parsed.figures.length, ok: `Saved ${parsed.figures.length} month${parsed.figures.length > 1 ? "s" : ""} for ${year}: ${parsed.figures.map((x) => MONTHS[x.month]).join(", ")}.` };
}
