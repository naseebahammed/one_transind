import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getDrill, getDrillLabels, getMonthly, getOverview, getSalesReturns, type DrillRow, type MonthPick } from "@/lib/data";
import {
  getComputedSalesIndicators,
  listEffectiveDepartmentTargets,
  mergeSalesSectorIndicators,
} from "@/lib/sales-indicators";
import { getSalesSectors } from "@/lib/sales-sectors";
import { getReturns } from "@/lib/returns";
import { getManagerTracking } from "@/lib/manager-tracking";
import { computeTargetAttainment, listSalesSectorIndicators, resolveSectorIndicators } from "@/lib/sales-targets";
import { fmt, MONTHS, MONTH_NAMES, money, pct, sum } from "@/lib/format";
import { link, parsePath } from "@/lib/url";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { SECTOR } from "@/lib/org";
import { translator, type Language } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { listSectors } from "@/lib/sectors";
import { listCompanies } from "@/lib/companies";
import { buildCompanyMonthlySeries, listSubsidiaryMonthlyBudgetRevenue, listSubsidiaryMonthlyRevenue } from "@/lib/group-revenue";
import { Drill } from "@/components/Drill";
import { CompareChart } from "@/components/charts";
import { MonthSelect } from "@/components/MonthSelect";
import { YearSelect } from "@/components/YearSelect";
import { Delta, Insights, Kpi, NotConnected, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Sales · One Transind" };

type Params = Promise<{ m?: string; year?: string; p?: string; s?: string; all?: string; tab?: string }>;
const TABS = [
  ["overview", "Overview"],
  ["team", "Team & targets"],
  ["quality", "Channels & returns"],
] as const;

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={4} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

const M = (x: number) => x / 1e6;

function PanelSkeleton({ height = 220 }: { height?: number }) {
  return (
    <div className="panel c12" aria-busy="true" style={{ minHeight: height, display: "grid", gap: 14, alignContent: "start" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div className="skeleton" style={{ width: 180, height: 18 }} />
        <div className="skeleton" style={{ width: 90, height: 14 }} />
      </div>
      <div className="skeleton" style={{ width: "100%", height: Math.max(80, height - 64) }} />
    </div>
  );
}

type InsightContext = { mn: string; years: number[]; ytd: number; ytdL: number; g25: number[] };

function buildSalesInsights(rows: DrillRow[], { mn, years, ytd, ytdL, g25 }: InsightContext): [string, string][] {
  const grow = rows.filter((r) => r.lastYear).map((r) => ({ ...r, g: pct(r.value, r.lastYear) })).sort((a, b) => b.g - a.g);
  const topBrand = rows[0];
  const peak = g25.indexOf(Math.max(...g25));
  const out: [string, string][] = [];
  if (grow.length > 1) {
    out.push(["good", `${grow[0].label} grew fastest in ${mn}: ${fmt(grow[0].g, 1)}% vs ${years[1]}.`]);
    const w = grow[grow.length - 1];
    out.push(
      w.g < 0
        ? ["bad", `${w.label} declined most in ${mn}: ${fmt(Math.abs(w.g), 1)}% vs ${years[1]}.`]
        : ["plain", `No decline in ${mn}: every line is at or above ${years[1]}.`],
    );
  }
  const totalValue = sum(rows.map((r) => r.value));
  if (topBrand) {
    out.push(["plain", `${topBrand.label} is the largest line in ${mn} with ${fmt(totalValue ? (topBrand.value / totalValue) * 100 : 0, 1)}% of sales.`]);
  }
  out.push(["plain", `Year to date ${fmt(ytd, 1)} M, ${fmt(pct(ytd, ytdL), 1)}% vs the same months of ${years[1]}.`]);
  if (g25[peak]) out.push(["plain", `${MONTHS[peak]} was the strongest month of ${years[1]} with ${fmt(g25[peak], 1)} M.`]);
  return out;
}

async function ErpDrillPanel({
  drillPromise,
  groupSectorLabel,
  title,
  urlPath,
  levels,
  rootLabel,
  showAll,
  yoyLabels,
  view,
  sector,
  language,
}: {
  drillPromise: Promise<[DrillRow[], string[]]>;
  groupSectorLabel?: string;
  title: string;
  urlPath: string[];
  levels: string[];
  rootLabel: string;
  showAll: boolean;
  yoyLabels: [string, string];
  view: { year: string; m: string };
  sector: string;
  language: Language;
}) {
  const [rows, labels] = await drillPromise;
  const drillLabels = groupSectorLabel ? [groupSectorLabel, ...labels] : labels;
  return (
    <Drill
      title={title}
      mode="yoy"
      rows={rows}
      labels={drillLabels}
      path={urlPath}
      levels={levels}
      rootLabel={rootLabel}
      all={showAll}
      yoyLabels={yoyLabels}
      language={language}
      href={(pp, a) => link("/sales", { ...view, p: pp.join("|"), s: sector, all: a ? "1" : undefined })}
    />
  );
}

async function ErpInsightsPanel({
  drillPromise,
  title,
  context,
}: {
  drillPromise: Promise<[DrillRow[], string[]]>;
  title: string;
  context: InsightContext;
}) {
  const [rows] = await drillPromise;
  return <Insights title={title} items={buildSalesInsights(rows, context)} />;
}

async function ManagerTargetsPanel({
  periodIso,
  monthLabel,
  language,
}: {
  periodIso: string;
  monthLabel: string;
  language: Language;
}) {
  const tracking = await getManagerTracking(periodIso).catch(() => null);
  const translate = translator(language);
  if (!tracking || !tracking.rows.some((r) => r.target > 0)) {
    return (
      <Panel span={12} title={`${translate("Manager targets")} · ${monthLabel}`}>
        <p className="empty">{translate("No manager targets available for this period.")}</p>
      </Panel>
    );
  }

  const totTarget = sum(tracking.rows.map((r) => r.target));
  const totSales = sum(tracking.rows.map((r) => r.sales));
  const totBalance = sum(tracking.rows.map((r) => Math.max(0, r.balance)));
  const totAch = totTarget > 0 ? (totSales / totTarget) * 100 : null;
  const elapsedPct = tracking.workingDays > 0 ? (tracking.daysGone / tracking.workingDays) * 100 : 0;
  const totProj =
    totTarget > 0 && tracking.daysGone > 0
      ? ((totSales / tracking.daysGone) * tracking.workingDays / totTarget) * 100
      : null;

  const projChip = (p: number | null) => {
    if (p === null) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = p >= 98 ? "good" : p >= 85 ? "warn" : "bad";
    return <span className={`chip ${cls} plain num`}>{fmt(p, 1)}%</span>;
  };

  return (
    <Panel
      span={12}
      title={`${translate("Manager targets")} · ${monthLabel}`}
      src={`${tracking.daysGone}/${tracking.workingDays} ${translate("working days")} · ${tracking.daysLeft} ${translate("left")}`}
    >
      {/* Working-Day Pace Bar */}
      {totAch !== null && (
        <div className="bank-contingent" style={{ marginTop: 0, marginBottom: 14, display: "grid", gap: 8 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, fontSize: 12.5 }}>
            <span>
              <span style={{ color: "var(--muted)" }}>{translate("Month elapsed")}: </span>
              <strong className="num">{fmt(elapsedPct, 1)}%</strong>
              <span style={{ color: "var(--muted)" }}> · {translate("Target achieved")}: </span>
              <strong className="num">{fmt(totAch, 1)}%</strong>
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ color: "var(--muted)" }}>{translate("Projected")}:</span>
              {projChip(totProj)}
            </span>
          </div>
          <div className="bank-util-track" style={{ height: 9, position: "relative" }}>
            <div
              className={`bank-util-fill ${totProj !== null && totProj < 85 ? "bad" : totProj !== null && totProj < 98 ? "warn" : ""}`}
              style={{ width: `${Math.min(100, Math.max(2, totAch))}%` }}
            />
          </div>
        </div>
      )}

      <div className="tw compact scroll">
        <table className="sticky-col sticky-head">
          <thead>
            <tr>
              <th>{translate("Manager")}</th>
              <th className="n">{translate("Target")}</th>
              <th className="n">{translate("Sales")}</th>
              <th className="n">%</th>
              <th className="n">{translate("Balance")}</th>
              <th className="n">{translate("Daily balance required")}</th>
              <th className="n">{translate("Projected %")}</th>
            </tr>
          </thead>
          <tbody>
            {tracking.rows.map((r) => (
              <tr key={r.manager}>
                <td style={{ fontWeight: 600, color: "var(--ink)" }}>{r.manager}</td>
                <td className="n num" style={{ color: "var(--muted)" }}>{r.target ? fmt(r.target) : "—"}</td>
                <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(r.sales)}</td>
                <td className="n num">{r.achievedPct === null ? "—" : `${fmt(r.achievedPct, 1)}%`}</td>
                <td className="n num" style={{ color: "var(--muted)" }}>{r.target ? fmt(r.balance) : "—"}</td>
                <td className="n num">{r.dailyRequired === null ? "—" : fmt(r.dailyRequired)}</td>
                <td className="n">{projChip(r.projectedPct)}</td>
              </tr>
            ))}
          </tbody>
          {tracking.rows.length > 1 && (
            <tfoot>
              <tr>
                <td>{translate("Total")} ({tracking.rows.length})</td>
                <td className="n num">{fmt(totTarget)}</td>
                <td className="n num">{fmt(totSales)}</td>
                <td className="n num">{totAch === null ? "—" : `${fmt(totAch, 1)}%`}</td>
                <td className="n num">{fmt(totBalance)}</td>
                <td className="n num">
                  {tracking.daysLeft > 0 ? fmt(Math.round(totBalance / tracking.daysLeft)) : "—"}
                </td>
                <td className="n">{projChip(totProj)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="note" style={{ marginTop: 8 }}>
        QAR. Sales through {tracking.throughDate}; {tracking.daysGone} of {tracking.workingDays} working days gone,{" "}
        {tracking.daysLeft} left (Fridays off).
      </p>
    </Panel>
  );
}

async function ReturnsPanel({
  periodIso,
  monthLabel,
  language,
}: {
  periodIso: string;
  monthLabel: string;
  language: Language;
}) {
  const returns = await getReturns(periodIso).catch(() => null);
  const translate = translator(language);
  if (!returns || returns.returns <= 0) {
    return (
      <Panel span={12} title={`${translate("Sales returns")} · ${monthLabel}`}>
        <p className="empty">{translate("No sales returns recorded for this period.")}</p>
      </Panel>
    );
  }

  return (
    <>
      {[
        [translate("Sales returns by supervisor"), translate("Supervisor"), returns.bySupervisor],
        [translate("Sales returns by brand"), translate("Brand"), returns.byBrand],
      ].map(([title, head, rows]) => (
        <Panel
          key={String(title)}
          span={6}
          title={`${title} · ${monthLabel}`}
          src={`${translate("Total returns")} ${money(returns.returns)} · ${translate("of")} ${money(returns.sales)}`}
        >
          <div className="tw compact scroll">
            <table className="sticky-head">
              <thead>
                <tr>
                  <th>{head as string}</th>
                  <th className="n">{translate("Returns")}</th>
                  <th className="n">{translate("Sales")}</th>
                  <th className="n">{translate("Return %")}</th>
                </tr>
              </thead>
              <tbody>
                {(rows as typeof returns.bySupervisor).map((r) => {
                  const high = r.ratePct !== null && r.ratePct >= 3;
                  return (
                    <tr key={r.name}>
                      <td style={{ fontWeight: 500, color: "var(--ink)" }}>{r.name}</td>
                      <td className={`n num${high ? " down" : ""}`} style={{ fontWeight: high ? 600 : 400 }}>
                        {fmt(r.returns)}
                      </td>
                      <td className="n num" style={{ color: "var(--muted)" }}>{fmt(r.sales)}</td>
                      <td className="n">
                        {r.ratePct === null ? (
                          <span style={{ color: "var(--muted)" }}>—</span>
                        ) : (
                          <span className={`chip ${high ? "bad" : "good"} plain num`}>{fmt(r.ratePct, 1)}%</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}
    </>
  );
}

async function SectorIndicatorsPanel({
  periodIso,
  month,
  pick,
  year,
  dept,
  deptLabel,
  sectorCodes,
  language,
}: {
  periodIso: string;
  month: number;
  pick: MonthPick;
  year: number;
  dept: string;
  deptLabel: string;
  sectorCodes: string[];
  language: Language;
}) {
  const translate = translator(language);
  const [indicatorRows, computedIndicators, returns] = await Promise.all([
    listSalesSectorIndicators(periodIso),
    getComputedSalesIndicators(month, dept),
    getSalesReturns(pick, dept ? [dept] : sectorCodes, year, true),
  ]);
  const indicators = mergeSalesSectorIndicators(computedIndicators, resolveSectorIndicators(indicatorRows, dept));
  const indMoney = (v: number | undefined) => (v !== undefined ? money(v) : undefined);
  const sectorKpis: [string, string?][] = [
    ["Key accounts", indMoney(indicators.get("key_accounts"))],
    ["HORECA", indMoney(indicators.get("horeca"))],
    ["Wholesale", indMoney(indicators.get("wholesale"))],
    ["Van sales", indMoney(indicators.get("van_sales"))],
    ["Returns rate", `${fmt(returns.sales ? (-returns.creditNotes / returns.sales) * 100 : 0, 1)}%`],
    ["Cancelled RV", indMoney(indicators.get("out_of_stock_loss"))],
  ];
  return (
    <Panel span={12} title={`${translate("Channel mix & indicators")} · ${dept ? deptLabel : translate("All")}`} src="QAR">
      <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))" }}>
        {sectorKpis.map(([l, v]) => (
          <div className="kpi" key={l} style={{ padding: "12px 14px" }}>
            <span className="l">{translate(l)}</span>
            <span className="v" style={{ fontSize: 20 }}>{v ?? <NotConnected />}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  const [, language, { m, year: rawYear, p, s: sector = "", all, tab: rawTab }] = await Promise.all([
    requireUser("sales"),
    getLanguage(),
    searchParams,
  ]);
  const translate = translator(language);

  const fullPath = parsePath(p);
  const groupMode = !sector;
  const groupSector = groupMode ? (fullPath[0] ?? "") : "";
  const path = groupMode ? (groupSector === SECTOR.trading ? fullPath.slice(1) : []) : fullPath;
  const dept = path[0] ?? "";
  const showGroup = groupMode && !dept && !groupSector;
  const otherSector = groupMode && !dept && groupSector !== "" && groupSector !== SECTOR.trading;

  const now = currentCalendarPeriod();
  const overviewPromise = getOverview(true);
  const yearInfoPromise = overviewPromise.then((ov) => {
    const topYear = Math.max(now.year, ov.year);
    const yearList = [topYear - 2, topYear - 1, topYear];
    const year = yearList.find((y) => String(y) === rawYear) ?? now.year;
    return { o: ov, yearList, year, years: [year - 2, year - 1, year] };
  });

  const groupRowsPromise = groupMode ? yearInfoPromise.then(({ years }) => listSubsidiaryMonthlyRevenue(years)) : Promise.resolve([]);
  const groupBudgetPromise = showGroup ? yearInfoPromise.then(({ year }) => listSubsidiaryMonthlyBudgetRevenue(year)) : Promise.resolve([]);
  const deptTargetsPromise = otherSector ? Promise.resolve([]) : yearInfoPromise.then(({ year }) => listEffectiveDepartmentTargets(year));
  for (const promise of [groupRowsPromise, groupBudgetPromise, deptTargetsPromise]) promise.catch(() => {});

  const [{ o, yearList, year, years }, allDepartments, groupSectors, groupCompanies, earlyHist] = await Promise.all([
    yearInfoPromise,
    otherSector ? Promise.resolve([]) : getSalesSectors(),
    groupMode ? listSectors().then((allSec) => allSec.filter(([key]) => key !== SECTOR.holding)) : Promise.resolve([] as [string, string][]),
    groupMode ? listCompanies().then((allCo) => allCo.filter((c) => c.sector !== SECTOR.holding)) : Promise.resolve([]),
    groupMode ? getMonthly(dept ? [dept] : [], true) : Promise.resolve(null),
  ]);

  const sectors = sector ? allDepartments.filter((d) => d.sector === sector) : allDepartments;
  const sectorCodes = sector ? sectors.map((d) => d.key) : [];
  if (sector && !sectors.length) {
    return <p className="empty">No departments are assigned to this sector yet. Assign them in Admin → Sales sectors.</p>;
  }

  const maxMonth = year === now.year ? now.month : 11;
  const rawM = Number(m);
  const allMonths = m === "all";
  const month = allMonths ? maxMonth : Math.min(maxMonth, Math.max(0, m && Number.isInteger(rawM) && rawM >= 1 ? rawM - 1 : maxMonth));
  const from = allMonths ? 0 : month;
  const pick: MonthPick = allMonths ? "all" : month;
  const urlPath = groupMode ? fullPath : path;
  const deptLabel = dept ? (sectors.find((s) => s.key === dept)?.label ?? dept) : "";
  const periodIso = `${year}-${String(month + 1).padStart(2, "0")}-01`;

  const showTracking = !dept && !sector && !otherSector && (year === now.year || year === o.year);
  const showIndicators = (year === now.year || year === o.year) && !otherSector && Boolean(dept || !sector);
  const availableTabs = TABS.filter(([k]) => {
    if (k === "team") return showTracking;
    if (k === "quality") return showTracking || showIndicators;
    return true;
  });
  const tab = availableTabs.find(([k]) => k === rawTab)?.[0] ?? "overview";

  const [hist, groupRows, groupBudget, deptTargets] = await Promise.all([
    earlyHist ? Promise.resolve(earlyHist) : getMonthly(dept ? [dept] : sectorCodes, true),
    groupRowsPromise,
    groupBudgetPromise,
    deptTargetsPromise,
  ]);

  const erpAt = (y: number, i: number) => hist.find((h) => h.year === y && h.month === i + 1)?.value ?? 0;
  const sectorAt = (key: string) => {
    const cos = groupCompanies.filter((c) => c.sector === key && c.active && !c.hidden);
    return (y: number, i: number) =>
      key === SECTOR.trading ? erpAt(y, i) : sum(cos.map((c) => buildCompanyMonthlySeries(groupRows, c.id, y)[i]));
  };
  const spanOf = (at: (y: number, i: number) => number, y: number) =>
    sum(Array.from({ length: month - from + 1 }, (_, i) => at(y, from + i)));

  const groupLines = groupSectors
    .map(([key, name]) => {
      const at = sectorAt(key);
      const ytdOf = (y: number) => sum(Array.from({ length: month + 1 }, (_, i) => at(y, i)));
      return { key, name, month: spanOf(at, year), lastYearMonth: spanOf(at, year - 1), ytd: ytdOf(year), lastYearYtd: ytdOf(year - 1) };
    })
    .filter((l) => l.month || l.lastYearMonth || l.ytd || l.lastYearYtd)
    .sort((a, b) => b.ytd - a.ytd);

  const groupTotal = {
    month: sum(groupLines.map((l) => l.month)),
    lastYearMonth: sum(groupLines.map((l) => l.lastYearMonth)),
    ytd: sum(groupLines.map((l) => l.ytd)),
    lastYearYtd: sum(groupLines.map((l) => l.lastYearYtd)),
  };

  const rowOf = (key: string, label: string, at: (y: number, i: number) => number): DrillRow => ({
    key,
    label,
    sub: "",
    value: spanOf(at, year),
    lastMonth: spanOf(at, year - 1),
    lastYear: spanOf(at, year - 1),
    twoYearsAgo: spanOf(at, year - 2),
    cost: 0,
    units: 0,
  });
  const companySales = (id: number) => (y: number, i: number) => buildCompanyMonthlySeries(groupRows, id, y)[i];

  const isErpDrill = !groupMode || groupSector === SECTOR.trading;
  const erpDrillPromise: Promise<[DrillRow[], string[]]> | null =
    tab === "overview" && isErpDrill
      ? Promise.all([
          getDrill(pick, "p", path, path.length ? [] : sectorCodes, year, true),
          path.length ? getDrillLabels(pick, "p", path) : Promise.resolve([] as string[]),
        ])
      : null;

  const groupDrillRows: DrillRow[] = isErpDrill
    ? []
    : groupSector
      ? groupCompanies
          .filter((c) => c.sector === groupSector && c.active && !c.hidden)
          .map((c) => rowOf(String(c.id), c.name, companySales(c.id)))
          .sort((a, b) => b.value - a.value)
      : groupLines.map((l) => rowOf(l.key, l.name, sectorAt(l.key))).sort((a, b) => b.value - a.value);

  const groupSectorName = groupSector ? (groupSectors.find(([k]) => k === groupSector)?.[1] ?? groupSector) : undefined;
  const drillLevels = (groupSector && groupSector !== SECTOR.trading
    ? ["Sectors", "Companies"]
    : ["Sectors", "Departments", "Brands", "Products"]
  ).map((level) => translate(level));

  const groupAt = (y: number, i: number) => sum(groupLines.map((l) => sectorAt(l.key)(y, i)));
  const val = (y: number, i: number) =>
    y === now.year && i > now.month ? null : showGroup ? groupAt(y, i) : otherSector ? sectorAt(groupSector)(y, i) : erpAt(y, i);
  const series = years.map((y) => Array.from({ length: 12 }, (_, i) => { const v = val(y, i); return v == null ? null : M(v); }));
  const [g24, g25, g26] = series.map((s) => s.map((v) => v ?? 0));
  const ytd = sum(g26.slice(0, month + 1));
  const ytdL = sum(g25.slice(0, month + 1));
  const spanG = (a: number[]) => sum(a.slice(from, month + 1));
  const [cur, prev, prev2] = [g26, g25, g24].map(spanG);
  const mn = allMonths ? `${MONTHS[0]}–${MONTHS[month]}` : MONTHS[month];
  const upTo = !allMonths && year === o.year && month === o.month ? ` (1–${o.day})` : "";
  const mParam = allMonths ? "all" : String(month + 1);
  const view = { year: String(year), m: mParam };
  const q = (patch: Record<string, string | undefined>) => link("/sales", { ...view, p: urlPath.join("|"), s: sector, tab, ...patch });

  const relevantCodes = dept ? new Set([dept]) : new Set(sectors.map((s) => s.key));
  const monthTargetRows = deptTargets.filter((t) => t.month >= from && t.month <= month && relevantCodes.has(t.code));
  const erpTargetQar = monthTargetRows.length ? sum(monthTargetRows.map((t) => t.target)) : 0;
  const groupTargetQar = showGroup ? erpTargetQar + spanG(groupBudget) : 0;
  const targetMonthQar = (showGroup ? groupTargetQar : otherSector ? 0 : erpTargetQar) || null;
  const attainment = computeTargetAttainment(cur * 1e6, targetMonthQar);

  const insightContext: InsightContext = { mn, years, ytd, ytdL, g25 };
  const currentMonthLabel = `${MONTHS[month]} ${year}`;

  return (
    <>
      {/* Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          {availableTabs.length > 1 && (
            <nav className="tabs" aria-label={translate("Sales views")}>
              {availableTabs.map(([k, label]) => (
                <Link
                  key={k}
                  href={q({ tab: k })}
                  aria-pressed={tab === k}
                  style={{ textDecoration: "none" }}
                >
                  {translate(label)}
                </Link>
              ))}
            </nav>
          )}
          <div className="tabs" role="group" aria-label={translate("Filter by sector")}>
            <Link href={link("/sales", { ...view, s: sector, tab })} aria-pressed={groupMode ? !groupSector : !dept} style={{ textDecoration: "none" }}>
              {translate("All")}
            </Link>
            {groupMode
              ? groupLines.map((l) => (
                  <Link key={l.key} href={link("/sales", { ...view, p: l.key, tab: "overview" })} aria-pressed={groupSector === l.key} style={{ textDecoration: "none" }}>
                    {l.name}
                  </Link>
                ))
              : sectors.map((s) => (
                  <Link key={s.key} href={link("/sales", { ...view, p: s.key, s: sector, tab: "overview" })} aria-pressed={dept === s.key} style={{ textDecoration: "none" }}>
                    {s.label}
                  </Link>
                ))}
          </div>
        </div>

        <div className="bank-toolbar-right">
          <YearSelect years={yearList} value={year} base={link("/sales", { m: mParam, p: urlPath.join("|"), s: sector, tab })} />
          <MonthSelect
            value={allMonths ? "all" : month}
            allLabel="All months"
            max={maxMonth}
            names={MONTH_NAMES}
            partial={year === now.year ? now.month : undefined}
            base={link("/sales", { year: view.year, p: urlPath.join("|"), s: sector, tab })}
          />
        </div>
      </div>

      {/* 4-Card Owner KPI Ribbon */}
      <div className="kpis">
        <Kpi
          label={`${translate("Sales")} ${mn}${upTo}`}
          value={`${fmt(cur, 2)} M`}
          unit="QAR"
          delta={<><Delta a={cur} b={prev} /> {translate("vs")} {mn} {years[1]}</>}
          spark={g26.slice(0, maxMonth + 1)}
          up={cur >= prev}
        />
        <Kpi
          label={translate("Year to date")}
          value={`${fmt(ytd, 1)} M`}
          unit="QAR"
          delta={<><Delta a={ytd} b={ytdL} /> {translate("vs same period last year")}</>}
          spark={g26.slice(0, month + 1)}
          up={ytd >= ytdL}
        />
        <Kpi
          label={translate("Target attainment")}
          value={attainment !== null ? `${fmt(attainment, 1)}%` : <NotConnected label={translate("Not connected")} />}
          delta={targetMonthQar !== null ? `${translate("Target")} ${fmt(M(targetMonthQar), 2)} M QAR` : undefined}
          up={attainment !== null ? attainment >= 100 : undefined}
        />
        <Kpi
          label={`${translate("vs")} ${mn} ${years[0]}`}
          value={`${fmt(prev2, 2)} M`}
          unit="QAR"
          delta={<Delta a={cur} b={prev2} />}
          spark={g24}
          up={cur >= prev2}
        />
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="grid">
          <Panel
            span={showGroup && groupLines.length > 0 ? 7 : 12}
            title={`${translate("Monthly comparison")}: ${years[2]} vs ${years[1]} and ${years[0]}${dept ? ` · ${deptLabel}` : groupSectorName ? ` · ${groupSectorName}` : ""}`}
            src="QAR M"
          >
            <CompareChart years={years} series={series} sel={month} href={(i) => q({ m: String(i + 1) })} />
            {year === o.year && (
              <p className="note" style={{ marginTop: 8 }}>
                {MONTHS[o.month]} {o.year} has data for days 1–{o.day} only; every other bar is a full month.
              </p>
            )}
          </Panel>

          {showGroup && groupLines.length > 0 && (
            <Panel span={5} title={translate("Revenue share by sector")} src={`${translate("YTD")} ${year} · QAR`}>
              <div style={{ display: "grid", gap: 6 }}>
                {groupLines.map((l) => {
                  const shareVal = groupTotal.ytd > 0 ? (l.ytd / groupTotal.ytd) * 100 : 0;
                  const yoy = l.lastYearYtd > 0 ? pct(l.ytd, l.lastYearYtd) : null;
                  return (
                    <Link
                      key={l.key}
                      href={link("/sales", { ...view, p: l.key, tab: "overview" })}
                      className="bank-util-row"
                    >
                      <div className="bank-util-head">
                        <span style={{ fontWeight: 600, color: "var(--ink)" }}>{l.name}</span>
                        <span className="num" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span>{money(l.ytd)}</span>
                          {yoy !== null && (
                            <span className={yoy >= 0 ? "up" : "down"} style={{ fontSize: 11.5 }}>
                              ({yoy >= 0 ? "+" : ""}{fmt(yoy, 1)}%)
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="bank-util-track">
                        <div className="bank-util-fill" style={{ width: `${Math.max(2, shareVal)}%` }} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </Panel>
          )}

          {showGroup && groupLines.length > 0 && (
            <Panel span={12} title={`${translate("Group sector scorecard")} · ${mn} ${year}`} src="QAR">
              <div className="tw">
                <table className="sticky-col">
                  <thead>
                    <tr>
                      <th>{translate("Sector")}</th>
                      <th className="n">{mn}{upTo}</th>
                      <th className="n">{translate("vs")} {years[1]}</th>
                      <th className="n">{translate("Year to date")}</th>
                      <th className="n">{translate("vs")} {years[1]}</th>
                      <th className="n">{translate("Share")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupLines.map((l) => {
                      const shareVal = groupTotal.ytd > 0 ? (l.ytd / groupTotal.ytd) * 100 : 0;
                      return (
                        <tr key={l.key}>
                          <td>
                            <Link href={link("/sales", { ...view, p: l.key, tab: "overview" })} className="bank-row-link">
                              <span>{l.name}</span>
                              <span style={{ color: "var(--muted)" }} aria-hidden="true">›</span>
                            </Link>
                          </td>
                          <td className="n num" style={{ fontWeight: 600 }}>{fmt(l.month)}</td>
                          <td className="n num"><Delta a={l.month} b={l.lastYearMonth} /></td>
                          <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(l.ytd)}</td>
                          <td className="n num"><Delta a={l.ytd} b={l.lastYearYtd} /></td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{fmt(shareVal, 1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>{translate("Group total")}</td>
                      <td className="n num">{fmt(groupTotal.month)}</td>
                      <td className="n num"><Delta a={groupTotal.month} b={groupTotal.lastYearMonth} /></td>
                      <td className="n num">{fmt(groupTotal.ytd)}</td>
                      <td className="n num"><Delta a={groupTotal.ytd} b={groupTotal.lastYearYtd} /></td>
                      <td className="n num">100.0%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Panel>
          )}

          {erpDrillPromise ? (
            <Suspense fallback={<PanelSkeleton height={260} />}>
              <ErpDrillPanel
                drillPromise={erpDrillPromise}
                groupSectorLabel={groupSectorName}
                title={`${translate("Sales breakdown")} · ${mn} ${year}`}
                urlPath={urlPath}
                levels={drillLevels}
                rootLabel={translate("All")}
                showAll={all === "1"}
                yoyLabels={[`${mn} ${years[1]}`, `${mn} ${years[0]}`]}
                view={view}
                sector={sector}
                language={language}
              />
            </Suspense>
          ) : (
            <Drill
              title={`${translate("Sales breakdown")} · ${mn} ${year}`}
              mode="yoy"
              rows={groupDrillRows}
              labels={groupSectorName ? [groupSectorName] : []}
              path={urlPath}
              levels={drillLevels}
              rootLabel={translate("All")}
              all={all === "1"}
              yoyLabels={[`${mn} ${years[1]}`, `${mn} ${years[0]}`]}
              language={language}
              href={(pp, a) => link("/sales", { ...view, p: pp.join("|"), s: sector, all: a ? "1" : undefined })}
            />
          )}

          {erpDrillPromise ? (
            <Suspense fallback={<PanelSkeleton height={150} />}>
              <ErpInsightsPanel drillPromise={erpDrillPromise} title={translate("Analysis")} context={insightContext} />
            </Suspense>
          ) : (
            <Insights title={translate("Analysis")} items={buildSalesInsights(groupDrillRows, insightContext)} />
          )}
        </div>
      )}

      {/* TAB 2: TEAM & TARGETS */}
      {tab === "team" && showTracking && (
        <div className="grid">
          <Suspense fallback={<PanelSkeleton height={260} />}>
            <ManagerTargetsPanel periodIso={periodIso} monthLabel={currentMonthLabel} language={language} />
          </Suspense>
        </div>
      )}

      {/* TAB 3: CHANNELS & RETURNS */}
      {tab === "quality" && (
        <div className="grid">
          {showIndicators && (
            <Suspense fallback={<PanelSkeleton height={160} />}>
              <SectorIndicatorsPanel
                periodIso={periodIso}
                month={month}
                pick={pick}
                year={year}
                dept={dept}
                deptLabel={deptLabel}
                sectorCodes={sectorCodes}
                language={language}
              />
            </Suspense>
          )}
          {showTracking && (
            <Suspense fallback={<PanelSkeleton height={220} />}>
              <ReturnsPanel periodIso={periodIso} monthLabel={currentMonthLabel} language={language} />
            </Suspense>
          )}
        </div>
      )}
    </>
  );
}
