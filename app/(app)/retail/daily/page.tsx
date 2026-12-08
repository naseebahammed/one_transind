import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { listBranchesForCompanies } from "@/lib/branches";
import { listCompanies } from "@/lib/companies";
import { listBranchesReceiptsPeriods } from "@/lib/company-figures";
import { fmt, MONTHS, MONTH_NAMES, pct, sum } from "@/lib/format";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { SECTOR } from "@/lib/org";
import { branchSummary, receiptTable } from "@/lib/receipts";
import { link } from "@/lib/url";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { CompanySelect } from "@/components/CompanySelect";
import { MonthSelect } from "@/components/MonthSelect";
import { YearSelect } from "@/components/YearSelect";
import { DayBars, Kpi, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Daily sales · Hypermarkets & Retail · One Transind" };
type Params = Promise<{ m?: string; year?: string; company?: string; branch?: string }>;

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<PageSkeleton kpis={3} hasFilters panels={2} />}><Content searchParams={searchParams} /></Suspense>;
}

const share = (part: number, whole: number) => (whole ? `${fmt((part / whole) * 100, 1)}%` : "-");

// Same source and layout as the Restaurants daily view: each branch's Daily Sales Deposit workbook (app.daily_receipts), gross sales exclude bank deposits.
async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("retail");
  const translate = translator(await getLanguage());
  const { m, year: rawYear, company: rawCompany, branch: rawBranch } = await searchParams;
  const back = <p><Link href="/retail" className="btn" style={{ textDecoration: "none" }}>{translate("‹ Hypermarkets & Retail")}</Link></p>;
  const companies = (await listCompanies("", SECTOR.retail)).filter((c) => c.active && !c.hidden);
  if (!companies.length) return <>{back}<Panel span={12} title={translate("Daily sales")}><p className="empty">No Hypermarkets &amp; Retail company is set up.</p></Panel></>;
  const allBranches = await listBranchesForCompanies(companies.map((c) => c.id));
  const company = companies.find((c) => String(c.id) === rawCompany); // undefined = all companies
  const shown = company ? [company] : companies;
  const branches = company ? allBranches.filter((b) => b.company_id === company.id) : allBranches;
  const chosenBranch = branches.find((b) => String(b.id) === rawBranch);
  const now = currentCalendarPeriod(), thisYear = now.year;
  const years = [thisYear - 2, thisYear - 1, thisYear];
  const year = years.includes(Number(rawYear)) ? Number(rawYear) : thisYear;
  const rawMonth = Number(m);
  const month = m && Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth - 1 : now.month;
  const active = branches.filter((b) => b.active && (!chosenBranch || b.id === chosenBranch.id));
  const periods = [{ year, month }, { year: year - 1, month }];
  const receipts = await listBranchesReceiptsPeriods(active.map((b) => b.id), periods);
  const load = (targetYear: number) => active.map((b) => {
    const table = receiptTable(receipts.get(`${b.id}|${targetYear}-${month}`) ?? [], targetYear, month);
    return { id: b.id, name: b.name, companyId: b.company_id, table, summary: branchSummary(table) };
  });
  const current = load(year), before = load(year - 1);
  const companyNames = new Map(shown.map((c) => [c.id, c.name]));
  // Two companies can have a branch with the same name, so with several companies shown the company name is added.
  const branchLabel = (name: string, companyId: number) => (shown.length > 1 ? `${companyNames.get(companyId) ?? ""} · ${name}` : name);
  const gross = sum(current.map((b) => b.summary.gross)), cash = sum(current.map((b) => b.summary.cash)), card = sum(current.map((b) => b.summary.card)), other = sum(current.map((b) => b.summary.deliveryApps));
  const lastYearGross = sum(before.map((b) => b.summary.gross));
  const monthName = `${MONTHS[month]} ${year}`;
  const withSales = current.filter((b) => b.summary.days > 0);
  const hasData = withSales.length > 0;
  // Day-by-day total of the shown branches; null when no branch has a figure that day (last year's month may be a day shorter).
  const dailyTotals = (list: typeof current) => (current[0]?.table.days ?? []).map((_, i) => { const dayValues = list.map((b) => b.table.days[i]?.gross ?? null); return dayValues.some((v) => v !== null) ? sum(dayValues.map((v) => v ?? 0)) : null; });
  // Shaded last-year bars only make sense when last year's books cover at least as many branches as this year's.
  const showLastYearBars = hasData && before.filter((b) => b.summary.days > 0).length >= withSales.length;
  // In the current month, hide days after today to avoid a long empty list.
  const lastDay = year === thisYear && month === now.month ? now.day : 31;

  return (
    <>
      {back}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <MonthSelect value={month} max={year === thisYear ? now.month : 11} names={MONTH_NAMES} partial={year === thisYear ? now.month : undefined} year={year} base={link("/retail/daily", { year: String(year), company: rawCompany, branch: rawBranch })} />
        <YearSelect years={years} value={year} base={link("/retail/daily", { m: String(month + 1), company: rawCompany, branch: rawBranch })} />
        <CompanySelect companies={companies.map((c) => ({ id: c.id, name: c.name }))} value={company?.id ?? "all"} allLabel={translate("All companies")} base={link("/retail/daily", { year: rawYear, m })} />
        <CompanySelect param="branch" label={translate("Branch")} companies={branches.map((b) => ({ id: b.id, name: b.name }))} value={chosenBranch?.id ?? "all"} allLabel={translate("All branches")} base={link("/retail/daily", { year: rawYear, m, company: rawCompany })} />
      </div>
      <div className="kpis kpis-n">
        <Kpi label={`${translate("Gross sales")} ${monthName}`} value={hasData ? `${fmt(gross)} QAR` : "-"} delta={hasData && lastYearGross ? <>{gross >= lastYearGross ? "▲" : "▼"} {fmt(Math.abs(pct(gross, lastYearGross)), 1)}% {translate("vs")} {MONTHS[month]} {year - 1}</> : undefined} up={gross >= lastYearGross} />
        <Kpi label={translate("Cash share")} value={hasData ? share(cash, gross) : "-"} />
        <Kpi label={translate("Card share")} value={hasData ? share(card, gross) : "-"} />
      </div>
      <div className="grid">
        <Panel span={12} title={`${translate("Daily gross sales")} · ${company?.name ?? translate("All companies")} · ${monthName}`} src={showLastYearBars ? `${translate("Shaded")}: ${MONTHS[month]} ${year - 1}` : undefined}>
          {!hasData ? <p className="empty">{translate("No daily sales uploaded for")} {monthName}.</p> : (
            <DayBars days={current[0].table.days.map((d) => `${String(d.day).padStart(2, "0")} ${MONTHS[month]}`)} values={dailyTotals(current)} compare={showLastYearBars ? dailyTotals(before) : undefined} compareLabel={`${MONTHS[month]} ${year - 1}`} />
          )}
          <p className="note" style={{ marginTop: 8 }}>From the branches&apos; Daily Sales Deposit workbooks. Gross sales exclude bank deposits, which repeat cash sales.</p>
        </Panel>
        <Panel span={12} title={`${translate("Branch performance")} · ${monthName}`}>
          {!hasData ? <p className="empty">{translate("No daily sales uploaded for")} {monthName}.</p> : (
            <div className="tw"><table>
              <thead><tr><th>{translate("Branch")}</th><th className="n">{translate("Gross sales")}</th><th className="n">{translate("Cash")}</th><th className="n">{translate("Card")}</th><th className="n">{translate("Other")}</th><th className="n">{translate("Days")}</th></tr></thead>
              <tbody>
                {withSales.map((b) => <tr key={b.id}><td>{branchLabel(b.name, b.companyId)}</td><td className="n num">{fmt(b.summary.gross)}</td><td className="n num">{fmt(b.summary.cash)}</td><td className="n num">{fmt(b.summary.card)}</td><td className="n num">{fmt(b.summary.deliveryApps)}</td><td className="n num">{b.summary.days}</td></tr>)}
                <tr><td><strong>{translate("Total")}</strong></td><td className="n num"><strong>{fmt(gross)}</strong></td><td className="n num">{fmt(cash)}</td><td className="n num">{fmt(card)}</td><td className="n num">{fmt(other)}</td><td className="n num" /></tr>
              </tbody>
            </table></div>
          )}
        </Panel>
        <Panel span={12} title={`${translate("Daily sales table")} · ${monthName}`}>
          {!hasData ? <p className="empty">{translate("No daily sales uploaded for")} {monthName}.</p> : (
            <div className="tw"><table>
              <thead><tr><th>{translate("Day")}</th>{withSales.map((b) => <th key={b.id} className="n">{branchLabel(b.name, b.companyId)}</th>)}<th className="n">{translate("Total")}</th></tr></thead>
              <tbody>
                {withSales[0].table.days.map((d, i) => d.day > lastDay ? null : (() => {
                  const values = withSales.map((b) => b.table.days[i].gross);
                  return <tr key={d.day}><td>{String(d.day).padStart(2, "0")} {MONTHS[month]}</td>{values.map((v, k) => <td key={k} className="n num">{v === null ? "" : fmt(v)}</td>)}<td className="n num">{values.some((v) => v !== null) ? fmt(sum(values.map((v) => v ?? 0))) : ""}</td></tr>;
                })())}
              </tbody>
            </table></div>
          )}
        </Panel>
      </div>
    </>
  );
}
