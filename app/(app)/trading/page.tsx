import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { getBreakdown, getDrill, getDrillLabels, getMonthly, getOverview, getStats } from "@/lib/data";
import { fmt, MONTHS, MONTH_NAMES, sum } from "@/lib/format";
import { link, parsePath } from "@/lib/url";
import { getFinalizedDoSales } from "@/lib/doc-type-report";
import { monthRange } from "@/lib/doc-type-report-helpers";
import { getMarketReturns } from "@/lib/market-returns";
import { translator, type Language } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { SECTOR } from "@/lib/org";
import { listSalesDepartmentTargets } from "@/lib/sales-targets";
import { getPeriod } from "@/lib/period";
import { salesTable } from "@/lib/server-config";
import { Drill } from "@/components/Drill";
import { MonthSelect } from "@/components/MonthSelect";
import { YearSelect } from "@/components/YearSelect";
import { Insights, Kpi, MarginChip, Panel } from "@/components/ui";
import { KpiSkeleton, PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Trading sales (actual) · One Transind" };
type Params = Promise<{ m?: string; year?: string; p?: string; c?: string; q?: string; all?: string }>;

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<PageSkeleton kpis={4} hasFilters panels={2} />}><Content searchParams={searchParams} /></Suspense>;
}

const mPct = (s: number, c: number) => (s ? (s - c) / s * 100 : 0);

type DeptPromise = ReturnType<typeof getBreakdown>;
type StatsPromise = ReturnType<typeof getStats>;
type DrillPromise = ReturnType<typeof getDrill>;

async function SalesKpi({ deptPromise, doSalesPromise, mn, language }: { deptPromise: DeptPromise; doSalesPromise: Promise<number>; mn: string; language: Language }) {
  const [dept, doSales] = await Promise.all([deptPromise, doSalesPromise]);
  const tot = sum(dept.rows.map((r) => r.value)) + (dept.doIncluded ? 0 : doSales);
  const translate = translator(language);
  return <Kpi label={`${translate("Total Posted + DO Sales")} ${mn}`} value={`${fmt(tot / 1e6, 2)} M`} delta={fmt(tot)} up />;
}

async function DoSalesKpi({ doSalesPromise, deptPromise, mn, language }: { doSalesPromise: Promise<number>; deptPromise: DeptPromise; mn: string; language: Language }) {
  // Once app.sales_do exists the department rows already include finalized DOs; before that they are posted only, so the DOs are added here.
  const [doSales, dept] = [await doSalesPromise, await deptPromise];
  const rowsTotal = sum(dept.rows.map((r) => r.value));
  const posted = dept.doIncluded ? rowsTotal - doSales : rowsTotal;
  const translate = translator(language);
  return (
    <>
      <Kpi label={`${translate("DO Sales (Finalized - Yet to Deliver & Post)")} ${mn}`} value={`${fmt(doSales / 1e6, 2)} M`} />
      <Kpi label={`${translate("Posted Sales")} ${mn}`} value={`${fmt(posted / 1e6, 2)} M`} delta={fmt(posted)} up />
    </>
  );
}

/** Month-to-date: sales so far against the month's management target (Admin -> Manual entry), pro-rated by days elapsed in the month the data reaches. */
async function MtdTargetKpi({ year, month, deptPromise, mn, language }: { year: number; month: number; deptPromise: DeptPromise; mn: string; language: Language }) {
  const translate = translator(language);
  const target = sum((await listSalesDepartmentTargets(year)).filter((t) => t.code === SECTOR.trading && t.month === month).map((t) => t.target));
  const sales = sum((await deptPromise).rows.map((r) => r.value));
  const period = await getPeriod(salesTable());
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const elapsed = period.year === year && period.month === month ? period.day : daysInMonth; // a finished month counts in full
  const proRated = target * elapsed / daysInMonth;
  return <Kpi label={`${translate("MTD target achieved")} ${mn}`} value={target ? `${fmt(sales / proRated * 100, 1)}%` : "–"} delta={target ? `${translate("MTD target")}: ${fmt(proRated)} (${elapsed}/${daysInMonth} ${translate("days")})` : translate("Not set")} up />;
}

/** Management target entered in Admin -> Manual entry: the share of the year target reached by the year's sales so far, with the year target underneath. */
async function MgmtTargetKpi({ year, language, yearSales }: { year: number; language: Language; yearSales: number }) {
  const rows = (await listSalesDepartmentTargets(year)).filter((t) => t.code === SECTOR.trading);
  const translate = translator(language);
  const yearTotal = sum(rows.map((t) => t.target));
  const achieved = yearTotal ? yearSales / yearTotal * 100 : 0;
  return <Kpi label={`${translate("MGMT target")} ${year} ${translate("achieved")}`} value={rows.length ? `${fmt(achieved, 1)}%` : "–"} delta={rows.length ? `${translate("Year target")}: ${fmt(yearTotal)}` : translate("Not set")} up />;
}

async function MarginKpi({ deptPromise, language }: { deptPromise: DeptPromise; language: Language }) {
  const dept = await deptPromise;
  const tot = sum(dept.rows.map((r) => r.value)), cost = sum(dept.rows.map((r) => r.cost));
  const translate = translator(language);
  return <Kpi label={translate("Gross margin")} value={`${fmt(mPct(tot, cost), 1)}%`} delta={`${translate("Cost")}: ${fmt(cost / 1e6, 2)} M`} up />;
}

async function MarketReturnsKpi({ returnsPromise, mn, language }: { returnsPromise: Promise<number | null>; mn: string; language: Language }) {
  const value = await returnsPromise;
  const translate = translator(language);
  return <Kpi label={`${translate("Market returns (damage / expiry)")} ${mn}`} value={value === null ? "–" : `${fmt(value / 1e6, 2)} M`} delta={value === null ? translate("Not set") : fmt(value)} up={false} />;
}

async function CustomersKpi({ deptPromise, language }: { deptPromise: DeptPromise; language: Language }) {
  const dept = await deptPromise;
  const tot = sum(dept.rows.map((r) => r.value));
  const active = dept.customers;
  const translate = translator(language);
  return <Kpi label={translate("Active customers")} value={fmt(active)} delta={`${translate("Avg per customer")}: ${fmt(active ? tot / active : 0)}`} up />;
}

async function DrillPanel({
  rowsPromise,
  labelsPromise,
  title,
  limit,
  path,
  levels,
  rootLabel,
  q,
  all,
  language,
  kind,
  monthParam,
  year,
  pp,
  cp,
}: {
  rowsPromise: DrillPromise;
  labelsPromise: Promise<string[]>;
  title: string;
  limit?: number;
  path: string[];
  levels: string[];
  rootLabel: string;
  q?: string;
  all: boolean;
  language: Language;
  kind: "p" | "c";
  monthParam: string;
  year: number;
  pp: string[];
  cp: string[];
}) {
  const [rows, labels] = await Promise.all([rowsPromise, labelsPromise]);
  const href = (nextPath: string[], showAll?: boolean) =>
    link("/trading", {
      m: monthParam,
      year: String(year),
      p: kind === "p" ? nextPath.join("|") : pp.join("|"),
      c: kind === "c" ? nextPath.join("|") : cp.join("|"),
      q,
      all: showAll ? kind : undefined,
    });
  return <Drill span={6} title={title} limit={limit} mode="margin" rows={rows} labels={labels} path={path} levels={levels} rootLabel={rootLabel} q={q} all={all} language={language} href={href} />;
}

async function TradingInsightsPanel({
  deptPromise,
  groupsPromise,
  brandsPromise,
  allMonths,
  language,
}: {
  deptPromise: DeptPromise;
  groupsPromise: StatsPromise;
  brandsPromise: StatsPromise;
  allMonths: boolean;
  language: Language;
}) {
  const [dept, groups, brands] = await Promise.all([deptPromise, groupsPromise, brandsPromise]);
  const translate = translator(language);
  const tot = sum(dept.rows.map((r) => r.value)), cost = sum(dept.rows.map((r) => r.cost)), ret = sum(dept.rows.map((r) => r.creditNotes));
  const active = dept.customers;
  const topGroups = groups.slice(0, 10), top10 = sum(topGroups.map((g) => g.value));
  const delivery = sum(groups.filter((g) => /talabat|snoonu/i.test(g.key)).map((g) => g.value));
  const lowBrands = brands.filter((b) => b.value > 50000 && mPct(b.value, b.cost) < 15).map((b) => b.key);
  const worstDept = [...dept.rows].sort((a, b) => a.creditNotes - b.creditNotes)[0];
  const insights: [string, string][] = tot ? [
    ...(brands.length ? [["warn", `${brands[0].key} is ${fmt(brands[0].value / tot * 100, 1)}% of sales; the top 3 brands (${brands.slice(0, 3).map((b) => b.key).join(", ")}) make ${fmt(sum(brands.slice(0, 3).map((b) => b.value)) / tot * 100, 1)}%.`] as [string, string]] : []),
    ...(groups.length ? [["warn", `The top 10 customer groups make ${fmt(top10 / tot * 100, 1)}% of sales; the largest, ${groups[0].key}, is ${fmt(groups[0].value / tot * 100, 1)}% across ${groups[0].customers} branches.`] as [string, string]] : []),
    ["good", `Delivery apps (Talabat, Snoonu) sold ${fmt(delivery / 1e6, 2)} M, ${fmt(delivery / tot * 100, 1)}% of sales.`],
    ["bad", `Returns total ${fmt(-ret / 1e6, 2)} M (${fmt(-ret / tot * 100, 1)}% of sales)${worstDept ? `, most in ${worstDept.key}` : ""}.`],
    ["plain", `Gross margin is ${fmt(mPct(tot, cost), 1)}%. Brands above 50k QAR under 15% margin: ${lowBrands.slice(0, 5).join(", ") || "none"}.`],
    ["plain", `${fmt(active)} customers bought ${fmt(dept.items)} different items ${allMonths ? "in this period" : "this month"}.`],
  ] : [];
  return <Insights title={translate("Analysis")} items={insights} />;
}

async function TopGroupsPanel({ deptPromise, groupsPromise, language }: { deptPromise: DeptPromise; groupsPromise: StatsPromise; language: Language }) {
  const [dept, groups] = await Promise.all([deptPromise, groupsPromise]);
  const translate = translator(language);
  const tot = sum(dept.rows.map((r) => r.value));
  const topGroups = groups.slice(0, 10);
  return (
    <Panel span={6} title={translate("Top customer groups")}>
      <div className="tw"><table>
        <thead><tr><th>{translate("Group")}</th><th className="n">{translate("Value")}</th><th className="n">{translate("Share")}</th><th className="n">{translate("Margin")}</th><th className="n">{translate("Branches")}</th></tr></thead>
        <tbody>{topGroups.map((x) => <tr key={x.key}><td>{x.key}</td><td className="n num">{fmt(x.value)}</td><td className="n num">{fmt(tot ? x.value / tot * 100 : 0, 1)}%</td><td className="n"><MarginChip s={x.value} c={x.cost} /></td><td className="n num">{x.customers}</td></tr>)}</tbody>
      </table></div>
    </Panel>
  );
}

async function TopBrandsPanel({ brandsPromise, language }: { brandsPromise: StatsPromise; language: Language }) {
  const brands = await brandsPromise;
  const translate = translator(language);
  return (
    <Panel span={6} title={translate("Top brands")} src={translate("Top 10 by sales")}>
      <div className="tw scroll"><table className="sticky-head">
        <thead><tr><th>{translate("Brand")}</th><th className="n">{translate("Value")}</th><th className="n">{translate("Margin")}</th><th className="n">{translate("Items")}</th><th className="n">{translate("Customers")}</th></tr></thead>
        <tbody>{[...brands].sort((a, b) => b.value - a.value).slice(0, 10).map((x) => <tr key={x.key}><td>{x.key}</td><td className="n num">{fmt(x.value)}</td><td className="n"><MarginChip s={x.value} c={x.cost} /></td><td className="n num">{x.items}</td><td className="n num">{x.customers}</td></tr>)}</tbody>
      </table></div>
    </Panel>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  const [, language, { m, year: rawYear, p, c, q, all }, o, monthly] = await Promise.all([
    requireUser("trading"),
    getLanguage(),
    searchParams,
    getOverview(true),
    getMonthly([], true),
  ]);
  const translate = translator(language);
  const rawM = Number(m);
  const allMonths = m === "all";
  const month = allMonths ? "all" as const : Math.min(11, Math.max(0, m && Number.isInteger(rawM) && rawM >= 1 ? rawM - 1 : o.month));
  const years = [...new Set([o.year, ...monthly.map((r) => r.year)])].sort((a, b) => b - a);
  const year = years.includes(Number(rawYear)) ? Number(rawYear) : o.year;
  const pp = parsePath(p), cp = parsePath(c);

  // Kick off all heavy ERP queries immediately so each KPI and panel streams in independently.
  const prowPromise = getDrill(month, "p", pp, [], year, true);
  const plabPromise = pp.length ? getDrillLabels(month, "p", pp) : Promise.resolve([] as string[]);
  const crowPromise = getDrill(month, "c", cp, [], year, true);
  const clabPromise = cp.length ? getDrillLabels(month, "c", cp) : Promise.resolve([] as string[]);
  const groupsPromise = getStats(month, "group", year, true);
  const brandsPromise = getStats(month, "brand", year, true);
  const deptPromise = getBreakdown(month, "dept", year, true);
  const doSalesPromise = getFinalizedDoSales(monthRange(year, month));
  const returnsPromise = getMarketReturns(monthRange(year, month));

  const mn = month === "all" ? `${translate("All months")} ${year}` : `${MONTHS[month]} ${year}`;
  const monthParam = month === "all" ? "all" : String(month + 1);

  return (
    <>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <h2 style={{ marginInlineEnd: "auto" }}>{translate("Trading sales (actual)")} · {mn}</h2>
        <MonthSelect value={month} allLabel={translate("All months")} max={11} names={MONTH_NAMES} partial={year === o.year ? o.month : undefined} year={year} base={link("/trading", { year: String(year) })} />
        <YearSelect years={years} value={year} base={link("/trading", { m: monthParam })} />
        <span className="live"><i></i>{translate("Actual")}</span>
        <form action="/trading"><input type="hidden" name="m" value={monthParam} /><input type="hidden" name="year" value={year} />{p && <input type="hidden" name="p" value={p} />}{c && <input type="hidden" name="c" value={c} />}{all && <input type="hidden" name="all" value={all} />}<input className="search" name="q" type="search" defaultValue={q ?? ""} placeholder={translate("Search brand, product or customer")} aria-label={translate("Search")} /></form>
      </div>
      <div className="kpis">
        <Suspense fallback={<KpiSkeleton />}>
          <SalesKpi deptPromise={deptPromise} doSalesPromise={doSalesPromise} mn={mn} language={language} />
        </Suspense>
        <Suspense fallback={<><KpiSkeleton /><KpiSkeleton /></>}>
          <DoSalesKpi doSalesPromise={doSalesPromise} deptPromise={deptPromise} mn={mn} language={language} />
        </Suspense>
        <Suspense fallback={<KpiSkeleton />}>
          <MarginKpi deptPromise={deptPromise} language={language} />
        </Suspense>
        <Suspense fallback={<KpiSkeleton />}>
          <MarketReturnsKpi returnsPromise={returnsPromise} mn={mn} language={language} />
        </Suspense>
        {month !== "all" && (
          <Suspense fallback={<KpiSkeleton />}>
            <MtdTargetKpi year={year} month={month} deptPromise={deptPromise} mn={mn} language={language} />
          </Suspense>
        )}
        <Suspense fallback={<KpiSkeleton />}>
          <MgmtTargetKpi year={year} language={language} yearSales={sum(monthly.filter((r) => r.year === year).map((r) => r.value))} />
        </Suspense>
        <Suspense fallback={<KpiSkeleton />}>
          <CustomersKpi deptPromise={deptPromise} language={language} />
        </Suspense>
      </div>
      <div className="grid">
        <Suspense fallback={<PanelSkeleton span={6} height={260} />}>
          <DrillPanel rowsPromise={prowPromise} labelsPromise={plabPromise} title={translate("Products drill-down")} limit={7} path={pp} levels={["Departments", "Brands", "Products"].map((level) => translate(level))} rootLabel={translate("All")} q={q} all={all === "p"} language={language} kind="p" monthParam={monthParam} year={year} pp={pp} cp={cp} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton span={6} height={260} />}>
          <DrillPanel rowsPromise={crowPromise} labelsPromise={clabPromise} title={translate("Customers drill-down")} limit={7} path={cp} levels={["Groups", "Branches / customers", "Brands", "Products"].map((level) => translate(level))} rootLabel={translate("All")} q={q} all={all === "c"} language={language} kind="c" monthParam={monthParam} year={year} pp={pp} cp={cp} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton span={12} height={150} />}>
          <TradingInsightsPanel deptPromise={deptPromise} groupsPromise={groupsPromise} brandsPromise={brandsPromise} allMonths={allMonths} language={language} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton span={6} height={240} />}>
          <TopGroupsPanel deptPromise={deptPromise} groupsPromise={groupsPromise} language={language} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton span={6} height={240} />}>
          <TopBrandsPanel brandsPromise={brandsPromise} language={language} />
        </Suspense>
      </div>
    </>
  );
}
