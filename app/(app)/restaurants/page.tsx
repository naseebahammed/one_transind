import Link from "next/link";
import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import { connection } from "next/server";
import { listBranchesForCompanies } from "@/lib/branches";
import { listCompanies } from "@/lib/companies";
import { listBranchesReceiptsPeriods, listCogsPeriods } from "@/lib/company-figures";
import { fmt, MONTHS, MONTH_NAMES, money, pct, sum } from "@/lib/format";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { SECTOR } from "@/lib/org";
import { branchSummary, deliveryAppTotals, receiptTable } from "@/lib/receipts";
import { link } from "@/lib/url";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { CompanySelect } from "@/components/CompanySelect";
import { MonthSelect } from "@/components/MonthSelect";
import { YearSelect } from "@/components/YearSelect";
import { DayBars, HBars, Kpi, MonthBars, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Restaurants · One Transind" };

type Params = Promise<{ m?: string; year?: string; company?: string; branch?: string; tab?: string }>;
const TABS = [
  ["overview", "Overview"],
  ["channels", "Channels & payments"],
  ["daily", "Daily register"],
] as const;

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

const share = (part: number, whole: number) => (whole ? `${fmt((part / whole) * 100, 1)}%` : "—");

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("restaurants");
  const translate = translator(await getLanguage());
  const { m, year: rawYear, company: rawCompany, branch: rawBranch, tab: rawTab } = await searchParams;
  const companies = (await listCompanies("", SECTOR.foodBeverage)).filter((c) => c.active && !c.hidden);
  if (!companies.length) {
    return (
      <Panel title={translate("Restaurants")}>
        <p className="empty">{translate("No restaurant company is set up.")}</p>
      </Panel>
    );
  }

  const allBranches = await listBranchesForCompanies(companies.map((c) => c.id));
  const branchLists = companies.map((c) => allBranches.filter((b) => b.company_id === c.id));
  const chosen = companies.findIndex((c) => String(c.id) === rawCompany);
  const pick =
    chosen >= 0
      ? chosen
      : branchLists.reduce((best, list, i) => (list.length > branchLists[best].length ? i : best), 0);
  const all = rawCompany === "all" || rawCompany === undefined;
  const company = companies[pick];
  const shown = all ? companies : [company];
  const branches = all ? allBranches : branchLists[pick];
  const chosenBranch = branches.find((b) => String(b.id) === rawBranch);

  const now = currentCalendarPeriod();
  const thisYear = now.year;
  const years = [thisYear - 2, thisYear - 1, thisYear];
  const year = years.includes(Number(rawYear)) ? Number(rawYear) : thisYear;
  const rawM = Number(m);
  const month = m && Number.isInteger(rawM) && rawM >= 1 && rawM <= 12 ? rawM - 1 : now.month;
  const active = branches.filter((b) => b.active && (!chosenBranch || b.id === chosenBranch.id));
  const allMonths = m === "all";
  const months = allMonths ? Array.from({ length: 12 }, (_, i) => i) : [month];
  const previous = { year: year - 1, month };
  const tab = TABS.find(([k]) => k === rawTab)?.[0] ?? "overview";

  const requestedPeriods = [
    ...months.map((mo) => ({ year, month: mo })),
    ...months.map((mo) => ({ year: previous.year, month: mo })),
  ];
  const [receiptsByBranchMonth, allCogsRows] = await Promise.all([
    listBranchesReceiptsPeriods(active.map((b) => b.id), requestedPeriods),
    listCogsPeriods(shown.map((c) => c.id), requestedPeriods),
  ]);

  const companyNames = new Map(shown.map((c) => [c.id, c.name]));
  const companyInitials = (companyId: number) =>
    (companyNames.get(companyId) ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase())
      .join("");
  const branchLabel = (name: string, companyId: number) =>
    shown.length > 1 ? `${companyInitials(companyId)} · ${name}` : name;

  const loadCogs = (targetYear: number) => {
    const rows = allCogsRows
      .filter((r) => r.year === targetYear)
      .map((r) => ({
        companyId: r.companyId,
        branch: r.branch ?? companyNames.get(r.companyId) ?? company.name,
        grossSales: r.grossSales,
        discount: r.discount,
        netSales: r.netSales,
        cogs: r.cogs,
      }))
      .filter((r) => !chosenBranch || r.branch === chosenBranch.name);
    const byName = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      const k = `${r.companyId}|${r.branch}`;
      const seen = byName.get(k);
      byName.set(
        k,
        !seen
          ? r
          : {
              companyId: r.companyId,
              branch: r.branch,
              grossSales: (seen.grossSales ?? 0) + (r.grossSales ?? 0),
              discount: (seen.discount ?? 0) + (r.discount ?? 0),
              netSales: (seen.netSales ?? 0) + (r.netSales ?? 0),
              cogs: (seen.cogs ?? 0) + (r.cogs ?? 0),
            },
      );
    }
    return [...byName.values()];
  };

  const load = (targetYear: number) => {
    const perMonth = months.map((mo) =>
      active.map((b) => receiptTable(receiptsByBranchMonth.get(`${b.id}|${targetYear}-${mo}`) ?? [], targetYear, mo)),
    );
    return active.map((b, i) => {
      const summaries = perMonth.map((tables) => branchSummary(tables[i]));
      const summary = {
        gross: sum(summaries.map((s) => s.gross)),
        cash: sum(summaries.map((s) => s.cash)),
        card: sum(summaries.map((s) => s.card)),
        deliveryApps: sum(summaries.map((s) => s.deliveryApps)),
        days: sum(summaries.map((s) => s.days)),
      };
      const appsMap: Record<string, number> = {};
      for (const tables of perMonth) {
        for (const [app, value] of Object.entries(deliveryAppTotals(tables[i]))) {
          appsMap[app] = (appsMap[app] ?? 0) + value;
        }
      }
      return {
        id: b.id,
        name: b.name,
        companyId: b.company_id,
        table: perMonth[0][i],
        byMonth: summaries.map((s) => (s.days > 0 ? s.gross : null)),
        summary,
        apps: appsMap,
      };
    });
  };

  const current = load(year);
  const before = load(previous.year);
  const cogsRows = loadCogs(year);
  const cogsBefore = loadCogs(previous.year);

  const cogsGross = sum(cogsRows.map((r) => r.grossSales ?? 0));
  const cogsNet = sum(cogsRows.map((r) => r.netSales ?? 0));
  const cogsCost = sum(cogsRows.map((r) => -(r.cogs ?? 0)));
  const cogsDiscount = sum(cogsRows.map((r) => Math.abs(r.discount ?? 0)));
  const cogsPct = cogsNet > 0 ? (cogsCost / cogsNet) * 100 : null;
  const discDenom = cogsGross > 0 ? cogsGross : cogsNet + cogsDiscount;
  const discPct = discDenom > 0 && cogsDiscount > 0 ? (cogsDiscount / discDenom) * 100 : null;

  const gross = sum(current.map((b) => b.summary.gross));
  const cash = sum(current.map((b) => b.summary.cash));
  const card = sum(current.map((b) => b.summary.card));
  const apps = sum(current.map((b) => b.summary.deliveryApps));
  const totalBranchDays = sum(current.map((b) => b.summary.days));

  const appSales = new Map<string, number>();
  for (const b of current) {
    for (const [app, value] of Object.entries(b.apps)) {
      appSales.set(app, (appSales.get(app) ?? 0) + value);
    }
  }
  const topApps = [...appSales.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const channels = ([[translate("In-store (Cash + Card)"), cash + card], ...topApps] as [string, number][]).sort(
    (x, y) => y[1] - x[1],
  );
  const channelTotal = sum(channels.map(([, value]) => value));

  const mn = allMonths ? `${year}` : `${MONTHS[month]} ${year}`;
  const monthParam = allMonths ? "all" : String(month + 1);
  const hasData = current.some((b) => b.summary.days > 0);
  const withSales = current.filter((b) => b.summary.days > 0);
  const monthlyOnly = !hasData && cogsRows.length > 0;

  const companyTotals = new Map<number, number>();
  for (const r of monthlyOnly
    ? cogsRows.map((c) => ({ companyId: c.companyId, value: c.grossSales ?? 0 }))
    : current.map((b) => ({ companyId: b.companyId, value: b.summary.gross }))) {
    companyTotals.set(r.companyId, (companyTotals.get(r.companyId) ?? 0) + r.value);
  }
  const companyBars = [...companyTotals]
    .map(([id, value]) => ({ label: companyNames.get(id) ?? "", value }))
    .filter((c) => c.value > 0)
    .sort((x, y) => y.value - x.value);

  const monthlyGrossSeries = (targetYear: number, loaded: typeof current): (number | null)[] =>
    Array.from({ length: 12 }, (_, mo) => {
      const receiptVals = loaded.map((b) => b.byMonth[mo] ?? null);
      if (receiptVals.some((v) => v !== null)) return sum(receiptVals.map((v) => v ?? 0));
      const cogsVals = allCogsRows
        .filter((r) => r.year === targetYear && r.month === mo && (!chosenBranch || (r.branch ?? companyNames.get(r.companyId) ?? company.name) === chosenBranch.name))
        .map((r) => r.grossSales ?? 0);
      return cogsVals.length ? sum(cogsVals) : null;
    });
  const curMonthlySeries = allMonths ? monthlyGrossSeries(year, current) : [];
  const prevMonthlySeries = allMonths ? monthlyGrossSeries(previous.year, before) : [];
  const hasCurMonthly = curMonthlySeries.some((v) => v !== null);
  const hasPrevMonthly = prevMonthlySeries.some((v) => v !== null);

  const dailyTotals = (branchesToAdd: typeof current) =>
    (withSales[0]?.table.days ?? []).map((_, i) => {
      const dayValues = branchesToAdd.map((b) => b.table.days[i]?.gross ?? null);
      return dayValues.some((v) => v !== null) ? sum(dayValues.map((v) => v ?? 0)) : null;
    });

  const shownGross = monthlyOnly ? cogsGross : gross;
  const lastMonthGross = Math.max(
    sum(before.map((b) => b.summary.gross)),
    sum(cogsBefore.map((r) => r.grossSales ?? 0)),
  );
  const grossYoY = (hasData || monthlyOnly) && lastMonthGross > 0 ? pct(shownGross, lastMonthGross) : null;
  const showLastYearBars = !allMonths && hasData && before.filter((b) => b.summary.days > 0).length >= withSales.length;
  const lastDay = year === thisYear && month === now.month ? now.day : 31;

  // Map COGS rows & prior-year receipts by (companyId|branchName) for unified branch scorecard
  const cogsByKey = new Map(cogsRows.map((r) => [`${r.companyId}|${r.branch.toLowerCase()}`, r]));
  const prevByBranchId = new Map(before.map((b) => [b.id, b.summary.gross]));
  const prevCogsByKey = new Map(cogsBefore.map((r) => [`${r.companyId}|${r.branch.toLowerCase()}`, r.grossSales ?? 0]));

  // Food cost alerts (branches >= 35% COGS)
  const highCogsAlerts = cogsRows
    .map((r) => {
      const net = r.netSales ?? 0;
      const cost = -(r.cogs ?? 0);
      const cPct = net > 0 ? (cost / net) * 100 : 0;
      const d = Math.abs(r.discount ?? 0);
      const dPct = (r.grossSales ?? 0) > 0 ? (d / (r.grossSales ?? 1)) * 100 : 0;
      const matchedBranch = branches.find((b) => b.company_id === r.companyId && b.name.toLowerCase() === r.branch.toLowerCase());
      return { ...r, cPct, dPct, branchId: matchedBranch?.id ?? null };
    })
    .filter((r) => r.cPct >= 35 && (r.netSales ?? 0) > 0)
    .sort((a, b) => b.cPct - a.cPct);

  const cogsChip = (val: number | null) => {
    if (val === null) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = val <= 32 ? "good" : val <= 35 ? "warn" : "bad";
    return <span className={`chip ${cls} plain num`}>{fmt(val, 1)}%</span>;
  };

  const tabHref = (nextTab: string) =>
    link("/restaurants", {
      year: String(year),
      m: monthParam,
      company: rawCompany,
      branch: rawBranch,
      tab: nextTab,
    });

  // Scorecard rows (live daily deposit branches, or COGS fallback when monthlyOnly)
  const scorecardRows = current
    .filter((b) => b.summary.gross !== 0)
    .map((b) => {
      const cKey = `${b.companyId}|${b.name.toLowerCase()}`;
      const cg = cogsByKey.get(cKey);
      const prevG = Math.max(prevByBranchId.get(b.id) ?? 0, prevCogsByKey.get(cKey) ?? 0);
      const bCogsNet = cg?.netSales ?? 0;
      const bCogsCost = -(cg?.cogs ?? 0);
      const bCogsPct = bCogsNet > 0 ? (bCogsCost / bCogsNet) * 100 : null;
      const bDisc = Math.abs(cg?.discount ?? 0);
      const bDiscDenom = (cg?.grossSales ?? 0) > 0 ? (cg?.grossSales ?? 0) : b.summary.gross;
      const bDiscPct = bDisc > 0 && bDiscDenom > 0 ? (bDisc / bDiscDenom) * 100 : null;
      const instore = b.summary.cash + b.summary.card;
      const yoy = prevG > 0 ? pct(b.summary.gross, prevG) : null;
      return {
        ...b,
        instore,
        avgPerDay: b.summary.days > 0 ? b.summary.gross / b.summary.days : 0,
        cogsPct: bCogsPct,
        discPct: bDiscPct,
        yoy,
      };
    })
    .sort((a, b) => b.summary.gross - a.summary.gross);

  return (
    <>
      {/* Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <nav className="tabs" aria-label={translate("Restaurant views")}>
            {TABS.map(([key, label]) => (
              <Link key={key} href={tabHref(key)} aria-pressed={tab === key} style={{ textDecoration: "none" }}>
                {translate(label)}
              </Link>
            ))}
          </nav>
        </div>

        <div className="bank-toolbar-right">
          <CompanySelect
            companies={companies.map((c) => ({ id: c.id, name: c.name }))}
            value={all ? "all" : company.id}
            allLabel={translate("All restaurants")}
            label={translate("Restaurant")}
            base={link("/restaurants", { year: String(year), m: monthParam, tab })}
          />
          <CompanySelect
            param="branch"
            label={translate("Branch")}
            companies={branches.map((b) => ({ id: b.id, name: b.name }))}
            value={chosenBranch?.id ?? "all"}
            allLabel={translate("All branches")}
            base={link("/restaurants", { year: String(year), m: monthParam, company: rawCompany, tab })}
          />
          <YearSelect
            years={years}
            value={year}
            base={link("/restaurants", { m: monthParam, company: rawCompany, branch: rawBranch, tab })}
          />
          <MonthSelect
            value={allMonths ? "all" : month}
            allLabel={translate("All months")}
            max={year === thisYear ? now.month : 11}
            names={MONTH_NAMES}
            partial={year === thisYear ? now.month : undefined}
            year={year}
            base={link("/restaurants", { year: String(year), company: rawCompany, branch: rawBranch, tab })}
          />
        </div>
      </div>

      {/* Food Cost Alert Banner */}
      {tab === "overview" && highCogsAlerts.length > 0 && (
        <div className="bank-alert" role="status">
          <div className="bank-alert-msg">
            <span className="chip bad plain">{translate("Food cost alert")}</span>
            <span>
              <strong>{branchLabel(highCogsAlerts[0].branch, highCogsAlerts[0].companyId)}</strong>{" "}
              {translate("food cost is")}{" "}
              <strong className="num">{fmt(highCogsAlerts[0].cPct, 1)}%</strong>{" "}
              {translate("of net sales (target < 33%)")}
              {highCogsAlerts[0].dPct > 0 && ` · ${fmt(highCogsAlerts[0].dPct, 1)}% ${translate("discounts")}`}
              {highCogsAlerts.length > 1 && ` · +${highCogsAlerts.length - 1} ${translate("more above 35%")}`}
            </span>
          </div>
          {highCogsAlerts[0].branchId && (
            <Link
              href={link("/restaurants", {
                year: String(year),
                m: monthParam,
                company: String(highCogsAlerts[0].companyId),
                branch: String(highCogsAlerts[0].branchId),
                tab: "overview",
              })}
              className="bank-alert-link"
            >
              {translate("Filter to branch")} →
            </Link>
          )}
        </div>
      )}

      {/* 5-Card F&B Owner KPI Ribbon */}
      <div className="kpis">
        <Kpi
          label={`${translate("Gross sales")} · ${mn}`}
          value={hasData || monthlyOnly ? money(shownGross) : "—"}
          unit={hasData || monthlyOnly ? "QAR" : undefined}
          delta={
            grossYoY !== null
              ? `${grossYoY >= 0 ? "▲" : "▼"} ${fmt(Math.abs(grossYoY), 1)}% ${translate("vs")} ${allMonths ? "" : `${MONTHS[previous.month]} `}${previous.year}`
              : undefined
          }
          up={grossYoY !== null ? grossYoY >= 0 : undefined}
        />
        <Kpi
          label={translate("Food cost (COGS %)")}
          value={cogsPct !== null ? `${fmt(cogsPct, 1)}%` : "—"}
          delta={cogsRows.length ? `${money(cogsCost)} QAR ${translate("of net sales")}` : translate("No COGS uploaded")}
          up={cogsPct !== null ? cogsPct <= 33 : undefined}
        />
        <Kpi
          label={translate("Discounts & promos")}
          value={discPct !== null ? `${fmt(discPct, 1)}%` : "—"}
          delta={cogsDiscount > 0 ? `${money(cogsDiscount)} QAR ${translate("given")}` : translate("No discount data")}
          up={discPct !== null ? discPct <= 5 : undefined}
        />
        <Kpi
          label={translate("Avg. daily / branch")}
          value={hasData && totalBranchDays > 0 ? money(gross / totalBranchDays) : "—"}
          unit={hasData && totalBranchDays > 0 ? "QAR/d" : undefined}
          delta={hasData ? `${fmt(totalBranchDays)} ${translate("branch-days")}` : undefined}
        />
        <Kpi
          label={translate("Delivery app share")}
          value={hasData && gross > 0 ? share(apps, gross) : "—"}
          delta={hasData && gross > 0 ? `${translate("In-store")}: ${share(cash + card, gross)}` : undefined}
          up={hasData && gross > 0 ? (apps / gross) * 100 <= 45 : undefined}
          href={tabHref("channels")}
        />
      </div>

      {/* TAB 1: OUTLET PULSE */}
      {tab === "overview" && (
        <div className="grid">
          <Panel
            span={7}
            title={`${translate(allMonths ? "Monthly gross sales" : "Daily gross sales")} · ${mn}`}
            src={
              allMonths
                ? hasPrevMonthly
                  ? `${previous.year} vs ${year} · QAR`
                  : "QAR"
                : !showLastYearBars
                  ? undefined
                  : `${translate("Shaded")}: ${MONTHS[month]} ${previous.year}`
            }
          >
            {allMonths ? (
              !hasCurMonthly ? (
                <p className="empty">{translate("No daily sales uploaded for")} {mn}.</p>
              ) : (
                <MonthBars
                  series={hasPrevMonthly ? [prevMonthlySeries, curMonthlySeries] : [curMonthlySeries]}
                  labels={hasPrevMonthly ? [String(previous.year), String(year)] : [String(year)]}
                />
              )
            ) : !hasData ? (
              <p className="empty">{translate("No daily sales uploaded for")} {mn}.</p>
            ) : (
              <DayBars
                days={withSales[0].table.days.map((d) => `${String(d.day).padStart(2, "0")} ${MONTHS[month]}`)}
                values={dailyTotals(current)}
                compare={showLastYearBars ? dailyTotals(before) : undefined}
                compareLabel={`${MONTHS[month]} ${previous.year}`}
              />
            )}
          </Panel>

          <Panel span={5} title={`${translate("Sales by restaurant & channel")} · ${mn}`}>
            <div style={{ display: "grid", gap: 16 }}>
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: 13, color: "var(--muted)", fontWeight: 600 }}>
                  {translate("By restaurant")}
                </h3>
                <HBars
                  unit=" QAR"
                  rows={companyBars.map((b) => ({ l: b.label, v: b.value, after: share(b.value, shownGross) }))}
                />
              </div>
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: 13, color: "var(--muted)", fontWeight: 600 }}>
                  {translate("By channel")}
                </h3>
                <HBars
                  unit=" QAR"
                  rows={hasData ? channels.map(([name, value]) => ({ l: name, v: value, after: share(value, channelTotal) })) : []}
                />
              </div>
            </div>

            {hasData && apps > 0 && (
              <Link
                href={tabHref("channels")}
                className="bank-contingent"
                style={{ textDecoration: "none", color: "inherit" }}
              >
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                    {translate("Total delivery aggregators")}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                    {share(apps, gross)} {translate("of gross sales")}
                  </div>
                </div>
                <div className="num" style={{ fontWeight: 700, color: "var(--warn)", whiteSpace: "nowrap" }}>
                  {money(apps)} QAR ›
                </div>
              </Link>
            )}
          </Panel>

          <Panel
            span={12}
            title={`${translate("Branch performance & food cost")} · ${mn}`}
            src={
              chosenBranch ? (
                <Link
                  href={link("/restaurants", { year: String(year), m: monthParam, company: rawCompany, tab })}
                  className="bank-alert-link"
                >
                  {translate("Show all branches")}
                </Link>
              ) : (
                `${translate("Food cost target < 33%")} · QAR`
              )
            }
          >
            {monthlyOnly ? (
              <div className="tw">
                <table>
                  <thead>
                    <tr>
                      <th>{translate("Branch")}</th>
                      <th className="n">{translate("Gross sales")}</th>
                      <th className="n">{translate("Net sales")}</th>
                      <th className="n">{translate("Cost of goods")}</th>
                      <th className="n">{translate("Food cost %")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cogsRows
                      .filter((r) => r.grossSales)
                      .sort((a, b) => (b.grossSales ?? 0) - (a.grossSales ?? 0))
                      .map((r) => {
                        const pctVal = (r.netSales ?? 0) > 0 ? (-(r.cogs ?? 0) / (r.netSales ?? 1)) * 100 : null;
                        return (
                          <tr key={`${r.companyId}|${r.branch}`}>
                            <td style={{ fontWeight: 600, color: "var(--ink)" }}>{branchLabel(r.branch, r.companyId)}</td>
                            <td className="n num">{fmt(r.grossSales ?? 0)}</td>
                            <td className="n num" style={{ color: "var(--muted)" }}>{fmt(r.netSales ?? 0)}</td>
                            <td className="n num">{fmt(-(r.cogs ?? 0))}</td>
                            <td className="n">{cogsChip(pctVal)}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                  {cogsRows.length > 1 && (
                    <tfoot>
                      <tr>
                        <td>{translate("Total")}</td>
                        <td className="n num">{fmt(shownGross)}</td>
                        <td className="n num">{fmt(cogsNet)}</td>
                        <td className="n num">{fmt(cogsCost)}</td>
                        <td className="n">{cogsChip(cogsPct)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            ) : !hasData ? (
              <p className="empty">{translate("No daily sales uploaded for")} {mn}.</p>
            ) : (
              <div className="tw">
                <table>
                  <thead>
                    <tr>
                      <th>{translate("Branch")}</th>
                      <th className="n">{translate("Gross sales")}</th>
                      <th className="n">{translate("Avg / day")}</th>
                      <th className="n">{translate("In-store %")}</th>
                      <th className="n">{translate("Delivery %")}</th>
                      <th className="n">{translate("Discounts %")}</th>
                      <th className="n">{translate("Food cost %")}</th>
                      <th className="n">{translate("YoY")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scorecardRows.map((b) => (
                      <tr key={b.id} className={chosenBranch?.id === b.id ? "fin-row-active" : undefined}>
                        <td>
                          <Link
                            href={link("/restaurants", {
                              year: String(year),
                              m: monthParam,
                              company: String(b.companyId),
                              branch: String(b.id),
                              tab: "overview",
                            })}
                            className="bank-row-link"
                          >
                            <span>{branchLabel(b.name, b.companyId)}</span>
                            <span style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 400 }}>· {b.summary.days}d</span>
                          </Link>
                        </td>
                        <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(b.summary.gross)}</td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{fmt(Math.round(b.avgPerDay))}</td>
                        <td className="n num">{share(b.instore, b.summary.gross)}</td>
                        <td className="n num">{share(b.summary.deliveryApps, b.summary.gross)}</td>
                        <td className="n num" style={{ color: b.discPct !== null && b.discPct >= 7 ? "var(--warn)" : "var(--muted)" }}>
                          {b.discPct !== null ? `${fmt(b.discPct, 1)}%` : "—"}
                        </td>
                        <td className="n">{cogsChip(b.cogsPct)}</td>
                        <td className={`n num${b.yoy !== null ? (b.yoy >= 0 ? " up" : " down") : ""}`}>
                          {b.yoy === null ? "—" : `${b.yoy >= 0 ? "▲" : "▼"} ${fmt(Math.abs(b.yoy), 1)}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {scorecardRows.length > 1 && (
                    <tfoot>
                      <tr>
                        <td>{translate("Total")} ({scorecardRows.length})</td>
                        <td className="n num">{fmt(gross)}</td>
                        <td className="n num">{totalBranchDays > 0 ? fmt(Math.round(gross / totalBranchDays)) : "—"}</td>
                        <td className="n num">{share(cash + card, gross)}</td>
                        <td className="n num">{share(apps, gross)}</td>
                        <td className="n num">{discPct !== null ? `${fmt(discPct, 1)}%` : "—"}</td>
                        <td className="n">{cogsChip(cogsPct)}</td>
                        <td className={`n num${grossYoY !== null ? (grossYoY >= 0 ? " up" : " down") : ""}`}>
                          {grossYoY === null ? "—" : `${grossYoY >= 0 ? "▲" : "▼"} ${fmt(Math.abs(grossYoY), 1)}%`}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 2: CHANNELS & PAYMENTS */}
      {tab === "channels" && (
        <Panel
          title={`${translate("Payment & delivery breakdown by branch")} · ${mn}`}
          src={translate("Cash share ≥ 22% highlighted for audit")}
        >
          {!hasData ? (
            <p className="empty">{translate("No daily sales deposit books uploaded for")} {mn}.</p>
          ) : (
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Branch")}</th>
                    <th className="n">{translate("Cash")}</th>
                    <th className="n">{translate("Card")}</th>
                    {topApps.map(([app]) => (
                      <th key={app} className="n">{app}</th>
                    ))}
                    <th className="n">{translate("Total gross")}</th>
                    <th className="n">{translate("Cash %")}</th>
                  </tr>
                </thead>
                <tbody>
                  {scorecardRows.map((b) => {
                    const cashPctVal = b.summary.gross > 0 ? (b.summary.cash / b.summary.gross) * 100 : 0;
                    return (
                      <tr key={b.id}>
                        <td style={{ fontWeight: 600, color: "var(--ink)" }}>{branchLabel(b.name, b.companyId)}</td>
                        <td className="n num">{fmt(b.summary.cash)}</td>
                        <td className="n num">{fmt(b.summary.card)}</td>
                        {topApps.map(([app]) => (
                          <td key={app} className="n num" style={{ color: "var(--muted)" }}>
                            {b.apps[app] ? fmt(b.apps[app]) : "—"}
                          </td>
                        ))}
                        <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(b.summary.gross)}</td>
                        <td className="n num" style={{ color: cashPctVal >= 22 ? "var(--warn)" : "var(--muted)", fontWeight: cashPctVal >= 22 ? 600 : 400 }}>
                          {fmt(cashPctVal, 1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {scorecardRows.length > 1 && (
                  <tfoot>
                    <tr>
                      <td>{translate("Total")}</td>
                      <td className="n num">{fmt(cash)}</td>
                      <td className="n num">{fmt(card)}</td>
                      {topApps.map(([app, totalVal]) => (
                        <td key={app} className="n num">{fmt(totalVal)}</td>
                      ))}
                      <td className="n num">{fmt(gross)}</td>
                      <td className="n num">{share(cash, gross)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </Panel>
      )}

      {/* TAB 3: DAILY REGISTER */}
      {tab === "daily" && (
        <Panel
          title={`${translate(allMonths ? "Monthly sales register" : "Daily sales deposit register")} · ${mn}`}
          src={translate(allMonths ? "Monthly gross sales by branch · QAR" : "Most recent day first · QAR")}
        >
          {!hasData ? (
            <p className="empty">{translate("No daily sales uploaded for")} {mn}.</p>
          ) : allMonths ? (
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Month")}</th>
                    {withSales.map((b) => (
                      <th key={b.id} className="n">{branchLabel(b.name, b.companyId)}</th>
                    ))}
                    <th className="n">{translate("Monthly total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {MONTH_NAMES.map((name, mo) => {
                    const values = withSales.map((b) => b.byMonth[mo] ?? null);
                    const anyValue = values.some((v) => v !== null);
                    if (!anyValue) return null;
                    return (
                      <tr key={name}>
                        <td style={{ color: "var(--ink)", fontWeight: 500 }}>
                          {name} {year}
                        </td>
                        {values.map((v, k) => (
                          <td
                            key={k}
                            className="n num"
                            style={{ color: v === null ? "var(--muted)" : undefined }}
                          >
                            {v === null ? "—" : fmt(v)}
                          </td>
                        ))}
                        <td className="n num" style={{ fontWeight: 600 }}>
                          {fmt(sum(values.map((v) => v ?? 0)))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Day")}</th>
                    {withSales.map((b) => (
                      <th key={b.id} className="n">{branchLabel(b.name, b.companyId)}</th>
                    ))}
                    <th className="n">{translate("Daily total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...withSales[0].table.days]
                    .map((d, i) => ({ d, i }))
                    .filter(({ d }) => d.day <= lastDay)
                    .reverse()
                    .map(({ d, i }) => {
                      const values = withSales.map((b) => b.table.days[i].gross);
                      const anyValue = values.some((v) => v !== null);
                      return (
                        <tr key={d.day}>
                          <td className="mono" style={{ color: "var(--ink)", fontWeight: 500 }}>
                            {String(d.day).padStart(2, "0")} {MONTHS[month]}
                          </td>
                          {values.map((v, k) => (
                            <td
                              key={k}
                              className={`n num${v === null && anyValue ? " down" : ""}`}
                              style={{ color: v === null && !anyValue ? "var(--muted)" : undefined }}
                            >
                              {v === null ? (anyValue ? translate("Missing") : "—") : fmt(v)}
                            </td>
                          ))}
                          <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>
                            {anyValue ? fmt(sum(values.map((v) => v ?? 0))) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>{translate("Total")}</td>
                    {withSales.map((b) => (
                      <td key={b.id} className="n num">{fmt(b.summary.gross)}</td>
                    ))}
                    <td className="n num">{fmt(gross)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
