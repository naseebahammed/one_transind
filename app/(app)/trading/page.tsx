import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getBreakdown, getDrill, getDrillLabels, getMonthly, getOverview, getStats } from "@/lib/data";
import { fmt, MONTHS, MONTH_NAMES, money, sum } from "@/lib/format";
import { link, parsePath } from "@/lib/url";
import { getFinalizedDoSales } from "@/lib/doc-type-report";
import { monthRange } from "@/lib/doc-type-report-helpers";
import { getMarketReturns } from "@/lib/market-returns";
import { translator, type Language } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { SECTOR } from "@/lib/org";
import { listSalesDepartmentTargets } from "@/lib/sales-targets";
import { getPeriod } from "@/lib/period";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { salesTable } from "@/lib/server-config";
import { Drill } from "@/components/Drill";
import { CompareChart } from "@/components/charts";
import { MonthSelect } from "@/components/MonthSelect";
import { YearSelect } from "@/components/YearSelect";
import { Insights, Kpi, MarginChip, Panel } from "@/components/ui";
import { KpiSkeleton, PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Trading sales (actual) · One Transind" };

type Params = Promise<{ m?: string; year?: string; p?: string; c?: string; q?: string; all?: string; tab?: string }>;
const TABS = [
  ["overview", "Overview"],
  ["drill", "Drill-down"],
  ["leaders", "Groups & brands"],
] as const;

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

const mPct = (s: number, c: number) => (s ? ((s - c) / s) * 100 : 0);

type DeptPromise = ReturnType<typeof getBreakdown>;
type StatsPromise = ReturnType<typeof getStats>;
type DrillPromise = ReturnType<typeof getDrill>;

async function SalesKpi({
  deptPromise,
  doSalesPromise,
  mn,
  language,
}: {
  deptPromise: DeptPromise;
  doSalesPromise: Promise<number>;
  mn: string;
  language: Language;
}) {
  const [dept, doSales] = await Promise.all([deptPromise, doSalesPromise]);
  const tot = sum(dept.rows.map((r) => r.value)) + (dept.doIncluded ? 0 : doSales);
  const translate = translator(language);
  return (
    <Kpi
      label={`${translate("Total Posted + DO Sales")} · ${mn}`}
      value={`${fmt(tot / 1e6, 2)} M`}
      unit="QAR"
      delta={`${fmt(tot)} QAR`}
    />
  );
}

async function MtdTargetKpi({
  year,
  month,
  deptPromise,
  mn,
  language,
}: {
  year: number;
  month: number;
  deptPromise: DeptPromise;
  mn: string;
  language: Language;
}) {
  const translate = translator(language);
  const target = sum(
    (await listSalesDepartmentTargets(year))
      .filter((t) => t.code === SECTOR.trading && t.month === month)
      .map((t) => t.target),
  );
  const sales = sum((await deptPromise).rows.map((r) => r.value));
  const period = await getPeriod(salesTable());
  const now = currentCalendarPeriod();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const elapsed =
    period.year === year && period.month === month
      ? period.day
      : now.year === year && now.month === month
        ? now.day
        : daysInMonth;
  const proRated = (target * elapsed) / daysInMonth;
  const achieved = proRated > 0 ? (sales / proRated) * 100 : null;
  return (
    <Kpi
      label={`${translate("MTD target achieved")} · ${mn}`}
      value={achieved !== null ? `${fmt(achieved, 1)}%` : "—"}
      delta={
        target
          ? `${translate("MTD target")}: ${money(proRated)} (${elapsed}/${daysInMonth} ${translate("days")})`
          : translate("Not set")
      }
      up={achieved !== null ? achieved >= 95 : undefined}
    />
  );
}

async function MgmtTargetKpi({
  year,
  language,
  yearSales,
}: {
  year: number;
  language: Language;
  yearSales: number;
}) {
  const rows = (await listSalesDepartmentTargets(year)).filter((t) => t.code === SECTOR.trading);
  const translate = translator(language);
  const yearTotal = sum(rows.map((t) => t.target));
  const achieved = yearTotal ? (yearSales / yearTotal) * 100 : null;
  return (
    <Kpi
      label={`${translate("MGMT target")} ${year}`}
      value={achieved !== null ? `${fmt(achieved, 1)}%` : "—"}
      delta={rows.length ? `${translate("Year target")}: ${money(yearTotal)} QAR` : translate("Not set")}
      up={achieved !== null ? achieved >= 90 : undefined}
    />
  );
}

async function MarginKpi({ deptPromise, language }: { deptPromise: DeptPromise; language: Language }) {
  const dept = await deptPromise;
  const tot = sum(dept.rows.map((r) => r.value));
  const cost = sum(dept.rows.map((r) => r.cost));
  const gm = mPct(tot, cost);
  const translate = translator(language);
  return (
    <Kpi
      label={translate("Gross margin")}
      value={`${fmt(gm, 1)}%`}
      delta={`${translate("Cost")}: ${fmt(cost / 1e6, 2)} M QAR`}
      up={gm >= 20}
    />
  );
}

async function MarketReturnsKpi({
  returnsPromise,
  mn,
  language,
}: {
  returnsPromise: Promise<number | null>;
  mn: string;
  language: Language;
}) {
  const value = await returnsPromise;
  const translate = translator(language);
  return (
    <Kpi
      label={`${translate("Market returns")} · ${mn}`}
      value={value === null ? "—" : `${fmt(value / 1e6, 2)} M`}
      unit={value !== null ? "QAR" : undefined}
      delta={value === null ? translate("Not set") : `${fmt(value)} QAR`}
      up={value === null ? undefined : value <= 0}
    />
  );
}

async function CustomersKpi({ deptPromise, language }: { deptPromise: DeptPromise; language: Language }) {
  const dept = await deptPromise;
  const tot = sum(dept.rows.map((r) => r.value));
  const active = dept.customers;
  const translate = translator(language);
  return (
    <Kpi
      label={translate("Active customers")}
      value={fmt(active)}
      delta={`${translate("Avg / customer")}: ${fmt(active ? Math.round(tot / active) : 0)} QAR`}
    />
  );
}

async function DepartmentMixPanel({
  deptPromise,
  mn,
  monthParam,
  year,
  language,
}: {
  deptPromise: DeptPromise;
  mn: string;
  monthParam: string;
  year: number;
  language: Language;
}) {
  const dept = await deptPromise;
  const translate = translator(language);
  const rows = [...dept.rows].sort((a, b) => b.value - a.value);
  const tot = sum(rows.map((r) => r.value));
  const maxVal = Math.max(1, ...rows.map((r) => r.value));

  return (
    <Panel span={5} title={`${translate("By department")} · ${mn}`} src="QAR">
      {rows.length === 0 ? (
        <p className="empty">{translate("No department sales for this period")}</p>
      ) : (
        <div style={{ display: "grid", gap: 6 }}>
          {rows.slice(0, 7).map((r) => {
            const shareVal = tot > 0 ? (r.value / tot) * 100 : 0;
            const barW = Math.max(2, (r.value / maxVal) * 100);
            return (
              <Link
                key={r.key}
                href={link("/trading", { m: monthParam, year: String(year), tab: "drill", p: r.key })}
                className="bank-util-row"
              >
                <div className="bank-util-head">
                  <span style={{ fontWeight: 600, color: "var(--ink)" }}>{r.key}</span>
                  <span className="num" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span>{money(r.value)}</span>
                    <span style={{ color: "var(--muted)", fontSize: 11.5 }}>({fmt(shareVal, 1)}%)</span>
                    <MarginChip s={r.value} c={r.cost} />
                  </span>
                </div>
                <div className="bank-util-track">
                  <div className="bank-util-fill" style={{ width: `${Math.min(100, barW)}%` }} />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </Panel>
  );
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
      tab: "drill",
      p: kind === "p" ? nextPath.join("|") : pp.join("|"),
      c: kind === "c" ? nextPath.join("|") : cp.join("|"),
      q,
      all: showAll ? kind : undefined,
    });
  return (
    <Drill
      span={6}
      title={title}
      limit={limit}
      mode="margin"
      rows={rows}
      labels={labels}
      path={path}
      levels={levels}
      rootLabel={rootLabel}
      q={q}
      all={all}
      language={language}
      href={href}
    />
  );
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
  const tot = sum(dept.rows.map((r) => r.value));
  const cost = sum(dept.rows.map((r) => r.cost));
  const ret = sum(dept.rows.map((r) => r.creditNotes));
  const active = dept.customers;
  const topGroups = groups.slice(0, 10);
  const top10 = sum(topGroups.map((g) => g.value));
  const delivery = sum(groups.filter((g) => /talabat|snoonu/i.test(g.key)).map((g) => g.value));
  const lowBrands = brands.filter((b) => b.value > 50000 && mPct(b.value, b.cost) < 15).map((b) => b.key);
  const worstDept = [...dept.rows].sort((a, b) => a.creditNotes - b.creditNotes)[0];
  const insights: [string, string][] = tot
    ? [
        ...(brands.length
          ? [
              [
                "warn",
                `${brands[0].key} is ${fmt((brands[0].value / tot) * 100, 1)}% of sales; the top 3 brands (${brands.slice(0, 3).map((b) => b.key).join(", ")}) make ${fmt((sum(brands.slice(0, 3).map((b) => b.value)) / tot) * 100, 1)}%.`,
              ] as [string, string],
            ]
          : []),
        ...(groups.length
          ? [
              [
                "warn",
                `The top 10 customer groups make ${fmt((top10 / tot) * 100, 1)}% of sales; the largest, ${groups[0].key}, is ${fmt((groups[0].value / tot) * 100, 1)}% across ${groups[0].customers} branches.`,
              ] as [string, string],
            ]
          : []),
        ["good", `Delivery apps (Talabat, Snoonu) sold ${fmt(delivery / 1e6, 2)} M, ${fmt((delivery / tot) * 100, 1)}% of sales.`],
        ["bad", `Returns total ${fmt(-ret / 1e6, 2)} M (${fmt((-ret / tot) * 100, 1)}% of sales)${worstDept ? `, most in ${worstDept.key}` : ""}.`],
        ["plain", `Gross margin is ${fmt(mPct(tot, cost), 1)}%. Brands above 50k QAR under 15% margin: ${lowBrands.slice(0, 5).join(", ") || "none"}.`],
        ["plain", `${fmt(active)} customers bought ${fmt(dept.items)} different items ${allMonths ? "in this period" : "this month"}.`],
      ]
    : [];
  return <Insights title={translate("Analysis")} items={insights} />;
}

async function TopGroupsPanel({
  deptPromise,
  groupsPromise,
  language,
}: {
  deptPromise: DeptPromise;
  groupsPromise: StatsPromise;
  language: Language;
}) {
  const [dept, groups] = await Promise.all([deptPromise, groupsPromise]);
  const translate = translator(language);
  const tot = sum(dept.rows.map((r) => r.value));
  const topGroups = groups.slice(0, 10);
  const topVal = sum(topGroups.map((g) => g.value));
  const topCost = sum(topGroups.map((g) => g.cost));
  return (
    <Panel span={6} title={translate("Top customer groups")} src={translate("Top 10 by sales · QAR")}>
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>{translate("Group")}</th>
              <th className="n">{translate("Value")}</th>
              <th className="n">{translate("Share")}</th>
              <th className="n">{translate("Margin")}</th>
              <th className="n">{translate("Branches")}</th>
            </tr>
          </thead>
          <tbody>
            {topGroups.map((x) => (
              <tr key={x.key}>
                <td style={{ fontWeight: 600, color: "var(--ink)" }}>{x.key}</td>
                <td className="n num" style={{ fontWeight: 600 }}>{fmt(x.value)}</td>
                <td className="n num" style={{ color: "var(--muted)" }}>{fmt(tot ? (x.value / tot) * 100 : 0, 1)}%</td>
                <td className="n"><MarginChip s={x.value} c={x.cost} /></td>
                <td className="n num" style={{ color: "var(--muted)" }}>{x.customers}</td>
              </tr>
            ))}
          </tbody>
          {topGroups.length > 0 && (
            <tfoot>
              <tr>
                <td>{translate("Top 10 total")}</td>
                <td className="n num">{fmt(topVal)}</td>
                <td className="n num">{fmt(tot ? (topVal / tot) * 100 : 0, 1)}%</td>
                <td className="n"><MarginChip s={topVal} c={topCost} /></td>
                <td className="n" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Panel>
  );
}

async function TopBrandsPanel({
  deptPromise,
  brandsPromise,
  language,
}: {
  deptPromise: DeptPromise;
  brandsPromise: StatsPromise;
  language: Language;
}) {
  const [dept, brands] = await Promise.all([deptPromise, brandsPromise]);
  const translate = translator(language);
  const tot = sum(dept.rows.map((r) => r.value));
  const topBrands = [...brands].sort((a, b) => b.value - a.value).slice(0, 10);
  const topVal = sum(topBrands.map((b) => b.value));
  const topCost = sum(topBrands.map((b) => b.cost));
  return (
    <Panel span={6} title={translate("Top brands")} src={translate("Top 10 by sales · QAR")}>
      <div className="tw scroll">
        <table className="sticky-head">
          <thead>
            <tr>
              <th>{translate("Brand")}</th>
              <th className="n">{translate("Value")}</th>
              <th className="n">{translate("Share")}</th>
              <th className="n">{translate("Margin")}</th>
              <th className="n">{translate("Items")}</th>
            </tr>
          </thead>
          <tbody>
            {topBrands.map((x) => (
              <tr key={x.key}>
                <td style={{ fontWeight: 600, color: "var(--ink)" }}>{x.key}</td>
                <td className="n num" style={{ fontWeight: 600 }}>{fmt(x.value)}</td>
                <td className="n num" style={{ color: "var(--muted)" }}>{fmt(tot ? (x.value / tot) * 100 : 0, 1)}%</td>
                <td className="n"><MarginChip s={x.value} c={x.cost} /></td>
                <td className="n num" style={{ color: "var(--muted)" }}>{x.items}</td>
              </tr>
            ))}
          </tbody>
          {topBrands.length > 0 && (
            <tfoot>
              <tr>
                <td>{translate("Top 10 total")}</td>
                <td className="n num">{fmt(topVal)}</td>
                <td className="n num">{fmt(tot ? (topVal / tot) * 100 : 0, 1)}%</td>
                <td className="n"><MarginChip s={topVal} c={topCost} /></td>
                <td className="n" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Panel>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  const [, language, { m, year: rawYear, p, c, q, all, tab: rawTab }, o, monthly] = await Promise.all([
    requireUser("trading"),
    getLanguage(),
    searchParams,
    getOverview(true),
    getMonthly([], true),
  ]);
  const translate = translator(language);
  const now = currentCalendarPeriod();
  const rawM = Number(m);
  const allMonths = m === "all";
  const month = allMonths
    ? ("all" as const)
    : Math.min(11, Math.max(0, m && Number.isInteger(rawM) && rawM >= 1 ? rawM - 1 : now.month));
  const years = [...new Set([now.year, o.year, ...monthly.map((r) => r.year)])].sort((a, b) => b - a);
  const year = years.includes(Number(rawYear)) ? Number(rawYear) : now.year;
  const pp = parsePath(p);
  const cp = parsePath(c);

  const defaultTab = pp.length || cp.length || q ? "drill" : "overview";
  const tab = TABS.find(([k]) => k === rawTab)?.[0] ?? defaultTab;

  // Kick off only the queries needed for the KPIs + active tab
  const deptPromise = getBreakdown(month, "dept", year, true);
  const doSalesPromise = getFinalizedDoSales(monthRange(year, month));
  const returnsPromise = getMarketReturns(monthRange(year, month));
  const needStats = tab === "overview" || tab === "leaders";
  const groupsPromise = needStats ? getStats(month, "group", year, true) : null;
  const brandsPromise = needStats ? getStats(month, "brand", year, true) : null;
  const prowPromise = tab === "drill" ? getDrill(month, "p", pp, [], year, true) : null;
  const plabPromise = tab === "drill" ? (pp.length ? getDrillLabels(month, "p", pp) : Promise.resolve([] as string[])) : null;
  const crowPromise = tab === "drill" ? getDrill(month, "c", cp, [], year, true) : null;
  const clabPromise = tab === "drill" ? (cp.length ? getDrillLabels(month, "c", cp) : Promise.resolve([] as string[])) : null;

  const mn = month === "all" ? `${translate("All months")} ${year}` : `${MONTHS[month]} ${year}`;
  const monthParam = month === "all" ? "all" : String(month + 1);

  // Build 3-year monthly comparison series for CompareChart on Overview
  const chartYears = [...years].sort((a, b) => a - b).filter((y) => y <= year).slice(-3);
  const chartSeries = chartYears.map((y) =>
    Array.from({ length: 12 }, (_, i) => {
      const hit = monthly.find((r) => r.year === y && r.month === i + 1);
      return hit && hit.value > 0 ? hit.value / 1e6 : null;
    }),
  );

  const tabHref = (nextTab: string) =>
    link("/trading", {
      m: monthParam,
      year: String(year),
      tab: nextTab,
      p: nextTab === "drill" ? p : undefined,
      c: nextTab === "drill" ? c : undefined,
      q: nextTab === "drill" ? q : undefined,
    });

  return (
    <>
      {/* Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <nav className="tabs" aria-label={translate("Trading views")}>
            {TABS.map(([k, label]) => (
              <Link key={k} href={tabHref(k)} aria-pressed={tab === k} style={{ textDecoration: "none" }}>
                {translate(label)}
              </Link>
            ))}
          </nav>
          <span className="live"><i></i>{translate("Actual")}</span>
        </div>

        <div className="bank-toolbar-right">
          <MonthSelect
            value={month}
            allLabel={translate("All months")}
            max={11}
            names={MONTH_NAMES}
            partial={year === now.year ? now.month : undefined}
            year={year}
            base={link("/trading", { year: String(year), tab })}
          />
          <YearSelect
            years={years}
            value={year}
            base={link("/trading", { m: monthParam, tab })}
          />
          <form action="/trading">
            <input type="hidden" name="m" value={monthParam} />
            <input type="hidden" name="year" value={year} />
            <input type="hidden" name="tab" value="drill" />
            {p && <input type="hidden" name="p" value={p} />}
            {c && <input type="hidden" name="c" value={c} />}
            {all && <input type="hidden" name="all" value={all} />}
            <input
              className="bank-search"
              name="q"
              type="search"
              defaultValue={q ?? ""}
              placeholder={translate("Search brand, product or customer...")}
              aria-label={translate("Search")}
            />
          </form>
        </div>
      </div>

      {/* Trading KPI Ribbon */}
      <div className="kpis">
        <Suspense fallback={<KpiSkeleton />}>
          <SalesKpi deptPromise={deptPromise} doSalesPromise={doSalesPromise} mn={mn} language={language} />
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
          <MgmtTargetKpi
            year={year}
            language={language}
            yearSales={sum(monthly.filter((r) => r.year === year).map((r) => r.value))}
          />
        </Suspense>
        <Suspense fallback={<KpiSkeleton />}>
          <CustomersKpi deptPromise={deptPromise} language={language} />
        </Suspense>
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="grid">
          <Panel
            span={7}
            title={`${translate("Monthly trading sales")} · ${chartYears.join(" / ")}`}
            src="QAR M"
          >
            <CompareChart
              years={chartYears}
              series={chartSeries}
              sel={month === "all" ? -1 : month}
              href={(i) => link("/trading", { m: String(i + 1), year: String(year), tab: "overview" })}
            />
          </Panel>

          <Suspense fallback={<PanelSkeleton span={5} height={260} />}>
            <DepartmentMixPanel
              deptPromise={deptPromise}
              mn={mn}
              monthParam={monthParam}
              year={year}
              language={language}
            />
          </Suspense>

          <Suspense fallback={<PanelSkeleton span={12} height={150} />}>
            <TradingInsightsPanel
              deptPromise={deptPromise}
              groupsPromise={groupsPromise!}
              brandsPromise={brandsPromise!}
              allMonths={allMonths}
              language={language}
            />
          </Suspense>
        </div>
      )}

      {/* TAB 2: DRILL-DOWN */}
      {tab === "drill" && (
        <div className="grid">
          <Suspense fallback={<PanelSkeleton span={6} height={280} />}>
            <DrillPanel
              rowsPromise={prowPromise!}
              labelsPromise={plabPromise!}
              title={translate("Products drill-down")}
              limit={10}
              path={pp}
              levels={["Departments", "Brands", "Products"].map((level) => translate(level))}
              rootLabel={translate("All")}
              q={q}
              all={all === "p"}
              language={language}
              kind="p"
              monthParam={monthParam}
              year={year}
              pp={pp}
              cp={cp}
            />
          </Suspense>
          <Suspense fallback={<PanelSkeleton span={6} height={280} />}>
            <DrillPanel
              rowsPromise={crowPromise!}
              labelsPromise={clabPromise!}
              title={translate("Customers drill-down")}
              limit={10}
              path={cp}
              levels={["Groups", "Branches / customers", "Brands", "Products"].map((level) => translate(level))}
              rootLabel={translate("All")}
              q={q}
              all={all === "c"}
              language={language}
              kind="c"
              monthParam={monthParam}
              year={year}
              pp={pp}
              cp={cp}
            />
          </Suspense>
        </div>
      )}

      {/* TAB 3: GROUPS & BRANDS */}
      {tab === "leaders" && (
        <div className="grid">
          <Suspense fallback={<PanelSkeleton span={6} height={280} />}>
            <TopGroupsPanel deptPromise={deptPromise} groupsPromise={groupsPromise!} language={language} />
          </Suspense>
          <Suspense fallback={<PanelSkeleton span={6} height={280} />}>
            <TopBrandsPanel deptPromise={deptPromise} brandsPromise={brandsPromise!} language={language} />
          </Suspense>
        </div>
      )}
    </>
  );
}
