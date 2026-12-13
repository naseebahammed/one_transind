import Link from "next/link";
import { requireUser } from "@/lib/guard";
import { canOpen } from "@/lib/modules";
import { SECTOR, SECTORS } from "@/lib/org";
import { listSectors } from "@/lib/sectors";
import { keyFor, plRows, report, years, loadReports } from "@/lib/reports";
import { listCompanies, type Company } from "@/lib/companies";
import { listEmployees } from "@/lib/employee-records";
import { latestHeadcount } from "@/lib/headcount";
import { latestBankPosition } from "@/lib/bank-position-records";
import { bankPositionSummary, highUtilizationAlerts } from "@/lib/bank-position";
import { latestSupplierAgeing } from "@/lib/supplier-ageing-records";
import {
  buildCompanyMonthlySeries,
  computeGroupMonthlyRevenue,
  computeGroupMonthlyTargetsMillions,
  listSubsidiaryMonthlyBudgetRevenue,
  listSubsidiaryMonthlyRevenue,
} from "@/lib/group-revenue";
import { getLogisticsOverview } from "@/lib/manual-report-records";
import { getCombinedReceivables, type CombinedReceivables } from "@/lib/receivables-rollup";
import { listEffectiveDepartmentTargets } from "@/lib/sales-indicators";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDrill, getOverview, type DrillRow } from "@/lib/data";
import { fmt, MONTHS, money, sum } from "@/lib/format";
import { link, parsePath } from "@/lib/url";
import { translator, type Language } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { Drill } from "@/components/Drill";
import { CompareChart, LineChart } from "@/components/charts";
import { Kpi, NotConnected, Panel } from "@/components/ui";
import { KpiSkeleton, PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Group dashboard · One Transind" };
type Params = Promise<{ p?: string; all?: string }>;
const sectorName = new Map<string, string>(SECTORS);
const FILE_SECTORS = [SECTOR.healthBeauty, SECTOR.retail].map((k) => [k, sectorName.get(k)!] as const);

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function TreasuryKpis({
  bankPromise,
  language,
  canFinance,
}: {
  bankPromise: ReturnType<typeof latestBankPosition>;
  language: Language;
  canFinance: boolean;
}) {
  if (!canFinance) return null;
  const { asOf, rows } = await bankPromise;
  const translate = translator(language);
  if (!asOf || !rows.length) return null;
  const s = bankPositionSummary(rows);
  return (
    <>
      <Kpi
        label={translate("Cash at bank")}
        value={money(s.cash)}
        unit="QAR"
        delta={s.availableRoom > 0 ? `${translate("Headroom")}: ${money(s.availableRoom)}` : `${translate("As of")} ${asOf}`}
        up
        href="/finance/banks"
      />
      <Kpi
        label={translate("Net debt position")}
        value={money(s.netDebt)}
        unit="QAR"
        delta={s.utilizationPct !== null ? `${fmt(s.utilizationPct, 0)}% ${translate("of limits used")}` : undefined}
        up={s.utilizationPct !== null ? s.utilizationPct < 85 : undefined}
        href="/finance/banks"
      />
    </>
  );
}

async function ReceivablesKpi({
  arPromise,
  language,
  canFinance,
}: {
  arPromise: Promise<CombinedReceivables | null>;
  language: Language;
  canFinance: boolean;
}) {
  const ar = await arPromise;
  const translate = translator(language);
  const over90Pct = ar && ar.total > 0 ? (ar.over90 / ar.total) * 100 : 0;
  return (
    <Kpi
      label={translate("Receivables outstanding")}
      value={ar ? money(ar.total) : <NotConnected label={translate("Not connected")} />}
      unit={ar ? "QAR" : undefined}
      delta={ar && ar.over90 > 0 ? `${fmt(over90Pct, 1)}% ${translate("over 90 days")}` : undefined}
      up={ar ? over90Pct < 20 : undefined}
      href={canFinance ? "/finance" : undefined}
    />
  );
}

async function EmployeesKpi({
  staffPromise,
  language,
  canHr,
}: {
  staffPromise: ReturnType<typeof listEmployees>;
  language: Language;
  canHr: boolean;
}) {
  const [staff, hc] = await Promise.all([staffPromise, Promise.resolve(latestHeadcount())]);
  const translate = translator(language);
  const activeStaff = hc ? hc.total : staff.filter((e) => !e.left).length;
  const sub = hc
    ? `${MONTHS[Number(hc.month.slice(5)) - 1]} ${hc.month.slice(0, 4)}`
    : staff.length
      ? `${fmt(staff.length)} ${translate("total on file")}`
      : undefined;
  return (
    <Kpi
      label={translate("Employees")}
      value={activeStaff > 0 ? fmt(activeStaff) : <NotConnected label={translate("Not connected")} />}
      delta={sub}
      href={canHr ? "/hr" : undefined}
    />
  );
}

async function TradingDrillPanel({
  erpDrillPromise,
  title,
  src,
  labels,
  path,
  levels,
  rootLabel,
  all,
  language,
}: {
  erpDrillPromise: Promise<DrillRow[]>;
  title: string;
  src: string;
  labels: string[];
  path: string[];
  levels: string[];
  rootLabel: string;
  all: boolean;
  language: Language;
}) {
  const rows = await erpDrillPromise;
  return (
    <Drill
      title={title}
      src={src}
      mode="mom"
      rows={rows}
      labels={labels}
      path={path}
      levels={levels}
      rootLabel={rootLabel}
      all={all}
      language={language}
      href={(pp, a) => link("/dashboard", { p: pp.join("|"), all: a ? "1" : undefined })}
    />
  );
}

async function TreasurySnapshotPanel({
  bankPromise,
  arPromise,
  apPromise,
  language,
}: {
  bankPromise: ReturnType<typeof latestBankPosition>;
  arPromise: Promise<CombinedReceivables | null>;
  apPromise: ReturnType<typeof latestSupplierAgeing>;
  language: Language;
}) {
  const [bankData, ar, apData] = await Promise.all([bankPromise, arPromise, apPromise]);
  const translate = translator(language);
  const bankSummary = bankData.asOf && bankData.rows.length ? bankPositionSummary(bankData.rows) : null;
  const totalPayables = apData.asOf && apData.rows.length ? apData.rows.filter((r) => r.total < 0).reduce((a, r) => a - r.total, 0) : 0;
  const hasAp = Boolean(apData.asOf && apData.rows.length);
  const nwc = (bankSummary?.cash ?? 0) + (ar?.total ?? 0) - totalPayables;
  const canNwc = Boolean(bankSummary || ar || hasAp);

  return (
    <Panel
      span={6}
      title={translate("Treasury & working capital")}
      src={
        <Link href="/finance" className="bank-alert-link">
          {translate("Finance")} ›
        </Link>
      }
    >
      <div className="tw compact">
        <table>
          <tbody>
            <tr>
              <td>{translate("Cash at bank")}</td>
              <td className="n num up" style={{ fontWeight: 600 }}>
                {bankSummary ? `${money(bankSummary.cash)} QAR` : "—"}
              </td>
            </tr>
            <tr>
              <td>{translate("Available credit headroom")}</td>
              <td className="n num">
                {bankSummary ? `${money(bankSummary.availableRoom)} QAR` : "—"}
              </td>
            </tr>
            <tr>
              <td>{translate("Payables (AP)")}</td>
              <td className="n num">
                {hasAp ? `${money(totalPayables)} QAR` : "—"}
              </td>
            </tr>
            <tr>
              <td style={{ fontWeight: 600, color: "var(--ink)" }}>{translate("Net working capital")}</td>
              <td className={`n num${canNwc ? (nwc >= 0 ? " up" : " down") : ""}`} style={{ fontWeight: 700 }}>
                {canNwc ? `${nwc > 0 ? "+" : ""}${money(nwc)} QAR` : "—"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

async function FollowUpPanel({
  arPromise,
  bankPromise,
  logisticsPromise,
  language,
  canFinance,
  canLogistics,
  span,
}: {
  arPromise: Promise<CombinedReceivables | null>;
  bankPromise: ReturnType<typeof latestBankPosition>;
  logisticsPromise: ReturnType<typeof getLogisticsOverview>;
  language: Language;
  canFinance: boolean;
  canLogistics: boolean;
  span: number;
}) {
  const [ar, bankData, logistics] = await Promise.all([arPromise, bankPromise, logisticsPromise]);
  const translate = translator(language);
  const notConnectedLabel = translate("Not connected");
  const lateShipments = logistics.shipments.filter((s) => ["late", "delayed"].includes(s.status.toLowerCase())).length;
  const hasShipmentFeed = logistics.shipments.length > 0;
  const bankAlerts = bankData.rows.length ? highUtilizationAlerts(bankData.rows, 85) : [];

  return (
    <Panel span={span} title={translate("Needs follow-up")}>
      <div className="tw compact">
        <table>
          <tbody>
            {canFinance && bankAlerts.length > 0 && (
              <tr>
                <td>
                  <span className={`chip ${bankAlerts[0].severity} plain`}>
                    {translate("Credit line")}
                  </span>
                </td>
                <td>
                  {bankAlerts[0].bank} · {bankAlerts[0].facility}
                </td>
                <td className="n num down" style={{ fontWeight: 600 }}>
                  {fmt(bankAlerts[0].utilizationPct, 1)}%
                </td>
                <td className="n">
                  <Link href="/finance/banks?tab=facilities&cat=borrowing" className="followup-link">
                    <span>{translate("View")}</span>
                    <span className="chev" aria-hidden="true">›</span>
                  </Link>
                </td>
              </tr>
            )}
            <tr>
              <td><span className="chip bad plain">{translate("Over 90 days")}</span></td>
              <td>{translate("Receivables")}</td>
              <td className={`n${ar ? " num" : ""}`}>
                {ar ? `${money(ar.over90)} QAR` : <NotConnected label={notConnectedLabel} />}
              </td>
              <td className="n">
                {canFinance && (
                  <Link href="/finance#receivables-collections" className="followup-link">
                    <span>{translate("View")}</span>
                    <span className="chev" aria-hidden="true">›</span>
                  </Link>
                )}
              </td>
            </tr>
            <tr>
              <td><span className="chip warn plain">{translate("Late")}</span></td>
              <td>{translate("Shipment tracking")}</td>
              <td className={`n${hasShipmentFeed ? " num" : ""}`}>
                {hasShipmentFeed ? fmt(lateShipments) : <NotConnected label={notConnectedLabel} />}
              </td>
              <td className="n">
                {canLogistics && (
                  <Link href="/logistics" className="followup-link">
                    <span>{translate("View")}</span>
                    <span className="chev" aria-hidden="true">›</span>
                  </Link>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

async function FileSalesPanels({
  reportsPromise,
  allCompanies,
  year,
  month,
  language,
}: {
  reportsPromise: ReturnType<typeof loadReports>;
  allCompanies: Company[];
  year: number;
  month: number;
  language: Language;
}) {
  const reports = await reportsPromise;
  const translate = translator(language);
  const fileSectorCompanies = FILE_SECTORS.map(([k]) => allCompanies.filter((c) => c.sector === k));
  const fileSales = FILE_SECTORS.map(([k, name], i) => {
    const cos = fileSectorCompanies[i].filter((c) => c.active && !c.hidden);
    const keys = cos.map(keyFor);
    const rev = (y: number) => report(reports, y, keys, plRows(reports, y, keys, "sales")).revenue;
    return { k, name, cos, rev, ys: years(reports, keys, "sales").slice(-3) };
  }).filter((s) => s.ys.length);
  const fileSpan = fileSales.length >= 2 ? 6 : 12;
  return (
    <>
      {fileSales.map((s) => (
        <Panel
          key={s.k}
          span={fileSpan}
          title={`${s.name} ${translate("sales by month")} (${s.cos.filter((c) => years(reports, keyFor(c), "sales").length).map((c) => c.name).join(", ")})`}
        >
          <CompareChart
            years={s.ys}
            series={s.ys.map((y) => s.rev(y).map((v) => v / 1e6 || null))}
            sel={s.ys.at(-1) === year ? month : -1}
          />
        </Panel>
      ))}
    </>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  const { modules } = await requireUser("dashboard");
  const overview = getOverview();

  // Kick off secondary queries immediately in parallel so they stream independently.
  const reportsPromise = loadReports();
  const staffPromise = listEmployees();
  const logisticsPromise = getLogisticsOverview();
  const bankPromise = latestBankPosition();
  const apPromise = latestSupplierAgeing();
  const arPromise = overview.then((ov) =>
    getCombinedReceivables({
      ytdErpSales: sum(ov.months.map((m) => m.value)),
      year: ov.year,
      month: ov.month,
      day: ov.day,
    }),
  );
  const erpDrillPromise = Promise.all([searchParams, overview]).then(([{ p }, o]) =>
    parsePath(p)[0] === SECTOR.trading ? getDrill(o.month, "p", []) : Promise.resolve([] as DrillRow[]),
  );

  for (const promise of [reportsPromise, staffPromise, logisticsPromise, bankPromise, apPromise, arPromise, erpDrillPromise]) {
    promise.catch(() => {});
  }

  const [
    language,
    { p, all },
    o,
    adminSectors,
    allCompanies,
    subsidiaryRows,
    subsidiaryBudgetMonths,
    erpTargets,
  ] = await Promise.all([
    getLanguage(),
    searchParams,
    overview,
    listSectors().then((allSec) => allSec.filter(([key]) => key !== SECTOR.holding)),
    listCompanies(),
    overview.then((ov) => listSubsidiaryMonthlyRevenue([ov.year - 2, ov.year - 1, ov.year])),
    overview.then((ov) => listSubsidiaryMonthlyBudgetRevenue(ov.year)),
    overview.then((ov) => listEffectiveDepartmentTargets(ov.year)),
  ]);
  const translate = translator(language);
  const erpYtd = sum(o.months.map((m) => m.value));

  const path = parsePath(p);
  const salesOf = (c: Company, y: number) => buildCompanyMonthlySeries(subsidiaryRows, c.id, y);
  const companyRow = (c: Company): DrillRow => {
    const m = o.month;
    const nowSeries = salesOf(c, o.year);
    return {
      key: String(c.id),
      label: c.name,
      sub: "",
      value: nowSeries[m],
      lastMonth: m ? nowSeries[m - 1] : salesOf(c, o.year - 1)[11],
      lastYear: salesOf(c, o.year - 1)[m],
      twoYearsAgo: salesOf(c, o.year - 2)[m],
      cost: 0,
      units: 0,
    };
  };

  const erp = o.months[o.month];
  const sectorCompanies = (k: string) => allCompanies.filter((c) => c.sector === k && c.active && !c.hidden);
  const isTradingDrill = path[0] === SECTOR.trading;
  const rows: DrillRow[] =
    path.length === 0
      ? adminSectors
          .map(([k, name]) => {
            if (k === SECTOR.trading) {
              return { key: k, label: name, sub: "", value: erp.value, lastMonth: o.beforeToDate, lastYear: 0, twoYearsAgo: 0, cost: 0, units: 0 };
            }
            const cos = sectorCompanies(k).map(companyRow);
            const total = (f: keyof DrillRow) => sum(cos.map((r) => r[f] as number));
            return {
              key: k,
              label: name,
              sub: `${cos.length} companies`,
              value: total("value"),
              lastMonth: total("lastMonth"),
              lastYear: total("lastYear"),
              twoYearsAgo: total("twoYearsAgo"),
              cost: 0,
              units: 0,
            };
          })
          .filter((r) => !r.sub?.startsWith("0 "))
          .sort((x, y) => y.value - x.value)
      : isTradingDrill
        ? []
        : sectorCompanies(path[0]).map(companyRow);

  const labels = path.length ? [adminSectors.find(([k]) => k === path[0])?.[1] ?? path[0]] : [];

  const sectors = adminSectors
    .map(([k, name]) => ({
      key: k,
      label: name,
      v: k === SECTOR.trading ? erpYtd : sum(sectorCompanies(k).map((c) => sum(salesOf(c, o.year).slice(0, o.month + 1)))),
    }))
    .filter((s) => s.v > 0)
    .sort((a, b) => b.v - a.v);

  const nonTradingCompanyIds = allCompanies
    .filter((c) => c.sector !== SECTOR.trading && c.sector !== SECTOR.holding && c.active && !c.hidden)
    .map((c) => c.id);
  const groupMonthlyQar = computeGroupMonthlyRevenue({
    erpMonths: o.months,
    throughMonth: o.month,
    nonTradingCompanyIds,
    subsidiaryRows,
    year: o.year,
  });
  const curGroupQar = groupMonthlyQar[o.month] ?? erp.value;
  const ytdGroupQar = sum(groupMonthlyQar);
  const monthly = groupMonthlyQar.map((v) => v / 1e6);
  const monthlyTarget = computeGroupMonthlyTargetsMillions({
    throughMonth: o.month,
    year: o.year,
    erpTargets,
    subsidiaryBudgetMonths,
  });
  const ytdTargetM = sum(monthlyTarget.slice(0, o.month + 1));
  const ytdAttainment = ytdTargetM > 0 ? (ytdGroupQar / 1e6 / ytdTargetM) * 100 : null;
  const sectorTotalYtd = sum(sectors.map((s) => s.v));

  const label = `${MONTHS[o.month]} ${o.year} (1–${o.day})`;
  const drillLevels = ["Sectors", "Companies"].map((level) => translate(level));

  const canSales = canOpen(modules, "sales");
  const canFinance = canOpen(modules, "finance");
  const canHr = canOpen(modules, "hr");
  const canLogistics = canOpen(modules, "logistics");
  const canRestaurants = canOpen(modules, "restaurants");

  return (
    <>
      {/* Executive Header Bar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <span className="chip plain">
            {translate("Live")} · {label}
          </span>
        </div>
        <div className="bank-toolbar-right">
          {canFinance && (
            <Link href="/finance" className="btn" style={{ textDecoration: "none" }}>
              {translate("Finance →")}
            </Link>
          )}
          {canFinance && (
            <Link href="/finance/banks" className="btn" style={{ textDecoration: "none" }}>
              {translate("Banks →")}
            </Link>
          )}
          {canSales && (
            <Link href="/sales" className="btn" style={{ textDecoration: "none" }}>
              {translate("Sales →")}
            </Link>
          )}
          {canRestaurants && (
            <Link href="/restaurants" className="btn" style={{ textDecoration: "none" }}>
              {translate("Restaurants →")}
            </Link>
          )}
        </div>
      </div>

      {/* 360° Holding KPI Ribbon */}
      <div className="kpis">
        <Kpi
          label={translate("Sales this month (posted)")}
          value={money(curGroupQar)}
          unit="QAR"
          delta={label}
          spark={monthly}
          href={canSales ? "/sales" : undefined}
        />
        <Kpi
          label={translate("Revenue year to date")}
          value={`${fmt(ytdGroupQar / 1e6, 1)} M`}
          unit="QAR"
          delta={ytdAttainment !== null ? `${fmt(ytdAttainment, 1)}% ${translate("of YTD target")}` : undefined}
          spark={monthly}
          up={ytdAttainment !== null ? ytdAttainment >= 95 : true}
          href={canSales ? "/sales" : undefined}
        />
        <Suspense fallback={canFinance ? <><KpiSkeleton /><KpiSkeleton /></> : null}>
          <TreasuryKpis bankPromise={bankPromise} language={language} canFinance={canFinance} />
        </Suspense>
        <Suspense fallback={<KpiSkeleton />}>
          <ReceivablesKpi arPromise={arPromise} language={language} canFinance={canFinance} />
        </Suspense>
        <Suspense fallback={<KpiSkeleton />}>
          <EmployeesKpi staffPromise={staffPromise} language={language} canHr={canHr} />
        </Suspense>
      </div>

      {/* Main 12-Column Executive Grid */}
      <div className="grid">
        {/* Row 1: Group Revenue vs Target + Clickable Sector Contribution */}
        <Panel
          span={7}
          title={translate("Group monthly revenue")}
          src={ytdTargetM > 0 ? `${translate("YTD target")}: ${fmt(ytdTargetM, 1)} M QAR` : "QAR M"}
        >
          <LineChart actual={monthly} target={monthlyTarget} />
        </Panel>

        <Panel
          span={5}
          title={translate("Revenue by sector")}
          src={`Jan–${MONTHS[o.month]} ${o.year} · QAR M`}
        >
          <div style={{ display: "grid", gap: 6 }}>
            {sectors.map((s) => {
              const shareVal = sectorTotalYtd > 0 ? (s.v / sectorTotalYtd) * 100 : 0;
              const active = path[0] === s.key;
              return (
                <Link
                  key={s.key}
                  href={link("/dashboard", { p: active ? undefined : s.key })}
                  className="bank-util-row"
                  style={active ? { background: "var(--brand-soft)" } : undefined}
                >
                  <div className="bank-util-head">
                    <span style={{ fontWeight: 600, color: "var(--ink)" }}>{s.label}</span>
                    <span className="num">
                      <strong>{fmt(s.v / 1e6, 1)} M</strong>{" "}
                      <span style={{ color: "var(--muted)" }}>({fmt(shareVal, 1)}%)</span>
                    </span>
                  </div>
                  <div className="bank-util-track">
                    <div className="bank-util-fill" style={{ width: `${Math.max(2, shareVal)}%` }} />
                  </div>
                </Link>
              );
            })}
          </div>

          {ytdAttainment !== null && (
            <div className="bank-contingent" style={{ fontSize: 12 }}>
              <span style={{ color: "var(--muted)" }}>{translate("YTD target attainment")}</span>
              <strong className={`num ${ytdAttainment >= 95 ? "up" : ""}`}>
                {fmt(ytdAttainment, 1)}%
              </strong>
            </div>
          )}
        </Panel>

        {/* Row 2: Interactive Sector -> Company Drill-Down */}
        {isTradingDrill ? (
          <Suspense fallback={<PanelSkeleton span={12} height={240} />}>
            <TradingDrillPanel
              erpDrillPromise={erpDrillPromise}
              title={translate("Sales this month (posted)")}
              src={label}
              labels={labels}
              path={path}
              levels={drillLevels}
              rootLabel={translate("All sectors")}
              all={all === "1"}
              language={language}
            />
          </Suspense>
        ) : (
          <Drill
            title={translate("Sales this month (posted)")}
            src={label}
            mode="mom"
            rows={rows}
            labels={labels}
            path={path}
            levels={drillLevels}
            rootLabel={translate("All sectors")}
            all={all === "1"}
            language={language}
            href={(pp, a) => link("/dashboard", { p: pp.join("|"), all: a ? "1" : undefined })}
          />
        )}

        {/* Row 3: Treasury Snapshot + Needs Follow-Up */}
        {canFinance && (
          <Suspense fallback={<PanelSkeleton span={6} height={170} />}>
            <TreasurySnapshotPanel
              bankPromise={bankPromise}
              arPromise={arPromise}
              apPromise={apPromise}
              language={language}
            />
          </Suspense>
        )}

        <Suspense fallback={<PanelSkeleton span={canFinance ? 6 : 12} height={170} />}>
          <FollowUpPanel
            arPromise={arPromise}
            bankPromise={bankPromise}
            logisticsPromise={logisticsPromise}
            language={language}
            canFinance={canFinance}
            canLogistics={canLogistics}
            span={canFinance ? 6 : 12}
          />
        </Suspense>

        {/* Row 4: Monthly Sales for File-Based Sectors */}
        <Suspense fallback={<><PanelSkeleton span={6} height={220} /><PanelSkeleton span={6} height={220} /></>}>
          <FileSalesPanels
            reportsPromise={reportsPromise}
            allCompanies={allCompanies}
            year={o.year}
            month={o.month}
            language={language}
          />
        </Suspense>
      </div>
    </>
  );
}
