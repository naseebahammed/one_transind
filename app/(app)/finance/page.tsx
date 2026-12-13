import Link from "next/link";
import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import { connection } from "next/server";
import { fmt, MONTHS, MONTH_NAMES, money, pct, sum } from "@/lib/format";
import { MonthBars } from "@/components/admin/FinanceCharts";
import { getCombinedReceivables, type CombinedReceivables } from "@/lib/receivables-rollup";
import { keyFor, report, years, loadReports } from "@/lib/reports";
import { listCompanies } from "@/lib/companies";
import { SECTOR } from "@/lib/org";
import { link } from "@/lib/url";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { translator, type Language } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { MonthSelect } from "@/components/MonthSelect";
import { YearSelect } from "@/components/YearSelect";
import { CompanySelect } from "@/components/CompanySelect";
import { latestBankPosition } from "@/lib/bank-position-records";
import { bankPositionSummary, highUtilizationAlerts } from "@/lib/bank-position";
import { latestSupplierAgeing } from "@/lib/supplier-ageing-records";
import { Empty, HBars, Kpi, NotConnected, Panel } from "@/components/ui";
import { KpiSkeleton, PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Finance · One Transind" };

type Params = Promise<{ company?: string; year?: string; m?: string; more?: string }>;

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function FinanceAlertStrip({
  bankPromise,
  arPromise,
  language,
}: {
  bankPromise: ReturnType<typeof latestBankPosition>;
  arPromise: Promise<CombinedReceivables | null>;
  language: Language;
}) {
  const [{ rows }, ar] = await Promise.all([bankPromise, arPromise]);
  const translate = translator(language);
  const bankAlerts = highUtilizationAlerts(rows, 85);
  const over90Pct = ar && ar.total > 0 ? (ar.over90 / ar.total) * 100 : 0;

  if (bankAlerts.length > 0) {
    const top = bankAlerts[0];
    return (
      <div className={`bank-alert${top.severity === "warn" ? " warn" : ""}`} role="status">
        <div className="bank-alert-msg">
          <span className={`chip ${top.severity} plain`}>
            {top.severity === "bad" ? translate("Credit alert") : translate("Tight headroom")}
          </span>
          <span>
            <strong>{top.bank} · {top.facility}</strong>{" "}
            {translate("at")}{" "}
            <strong className="num">{fmt(top.utilizationPct, 1)}%</strong>{" "}
            {translate("utilization")} ({money(top.available)} QAR {translate("remaining")}).
            {bankAlerts.length > 1 && ` +${bankAlerts.length - 1} ${translate("more above 85%")}`}
          </span>
        </div>
        <Link href="/finance/banks?tab=facilities&cat=borrowing" className="bank-alert-link">
          {translate("Review bank facilities")} →
        </Link>
      </div>
    );
  }

  if (ar && ar.over90 > 0 && over90Pct >= 20) {
    return (
      <div className="bank-alert warn" role="status">
        <div className="bank-alert-msg">
          <span className="chip warn plain">{translate("Collections")}</span>
          <span>
            <strong>{money(ar.over90)} QAR</strong> ({fmt(over90Pct, 1)}%){" "}
            {translate("of receivables are over 90 days past due.")}
          </span>
        </div>
        <a href="#receivables-collections" className="bank-alert-link">
          {translate("View overdue invoices")} ↓
        </a>
      </div>
    );
  }

  return null;
}

async function LiquidityWorkingCapitalKpis({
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

  const hasBank = Boolean(bankData.asOf && bankData.rows.length);
  const bankSummary = hasBank ? bankPositionSummary(bankData.rows) : null;

  const hasAp = Boolean(apData.asOf && apData.rows.length);
  const totalPayables = hasAp ? apData.rows.filter((r) => r.total < 0).reduce((a, r) => a - r.total, 0) : 0;
  const advances = hasAp ? apData.rows.filter((r) => r.total > 0).reduce((a, r) => a + r.total, 0) : 0;
  const overOneYear = hasAp ? apData.rows.filter((r) => r.overOneYear < 0).reduce((a, r) => a - r.overOneYear, 0) : 0;
  const apOverYrPct = totalPayables > 0 ? (overOneYear / totalPayables) * 100 : 0;

  const over90Pct = ar && ar.total > 0 ? (ar.over90 / ar.total) * 100 : 0;
  const canComputeNwc = hasBank || Boolean(ar) || hasAp;
  const nwc = (bankSummary?.cash ?? 0) + (ar?.total ?? 0) - totalPayables;

  return (
    <div className="kpis">
      <Kpi
        label={translate("Cash at bank")}
        value={bankSummary ? money(bankSummary.cash) : <NotConnected label={translate("Not connected")} />}
        unit={bankSummary ? "QAR" : undefined}
        delta={bankData.asOf ? `${translate("As of")} ${bankData.asOf}` : undefined}
        up
        href="/finance/banks"
      />
      <Kpi
        label={translate("Net debt position")}
        value={bankSummary ? money(bankSummary.netDebt) : <NotConnected label={translate("Not connected")} />}
        unit={bankSummary ? "QAR" : undefined}
        delta={
          bankSummary?.utilizationPct !== null && bankSummary?.utilizationPct !== undefined
            ? `${fmt(bankSummary.utilizationPct, 0)}% ${translate("of limits used")}`
            : undefined
        }
        up={bankSummary ? (bankSummary.utilizationPct ?? 0) < 85 : undefined}
        href="/finance/banks"
      />
      <Kpi
        label={translate("Receivables (AR)")}
        value={ar ? money(ar.total) : <NotConnected label={translate("Not connected")} />}
        unit={ar ? "QAR" : undefined}
        delta={ar && ar.over90 > 0 ? `${fmt(over90Pct, 1)}% ${translate("over 90 days")}` : undefined}
        up={ar ? over90Pct < 20 : undefined}
        href="#receivables-collections"
      />
      <Kpi
        label={translate("Payables (AP)")}
        value={hasAp ? money(totalPayables) : <NotConnected label={translate("Not connected")} />}
        unit={hasAp ? "QAR" : undefined}
        delta={
          hasAp
            ? `${fmt(apOverYrPct, 1)}% ${translate("over 1 yr")}${advances > 0 ? ` · ${money(advances)} ${translate("adv.")}` : ""}`
            : undefined
        }
        up={hasAp ? apOverYrPct < 15 : undefined}
        href="/finance/payables"
      />
      <Kpi
        label={translate("Net working capital")}
        value={canComputeNwc ? `${nwc > 0 ? "+" : ""}${money(nwc)}` : <NotConnected label={translate("Not connected")} />}
        unit={canComputeNwc ? "QAR" : undefined}
        delta={translate("Cash + AR − AP")}
        up={nwc >= 0}
      />
    </div>
  );
}

async function ReceivablesAgingPanel({
  arPromise,
  language,
}: {
  arPromise: Promise<CombinedReceivables | null>;
  language: Language;
}) {
  const ar = await arPromise;
  const translate = translator(language);
  const share = (v: number) => (ar && ar.total > 0 ? `${fmt((v / ar.total) * 100, 1)}%` : undefined);
  const overdue30Plus = ar ? ar.days31To60 + ar.days61To90 + ar.over90 : 0;

  return (
    <Panel
      span={5}
      title={translate("Receivables aging")}
      src={ar ? `${translate("As of")} ${ar.latestAsOf}` : undefined}
    >
      {ar ? (
        <>
          <HBars
            rows={[
              { l: translate("Not due"), v: ar.notDue, after: share(ar.notDue) },
              { l: translate("1–30 days"), v: ar.days1To30, after: share(ar.days1To30) },
              { l: translate("31–60 days"), v: ar.days31To60, cls: "warn", after: share(ar.days31To60) },
              { l: translate("61–90 days"), v: ar.days61To90, cls: "warn", after: share(ar.days61To90) },
              { l: translate("Over 90 days"), v: ar.over90, cls: "bad", after: share(ar.over90) },
            ]}
            unit=" QAR"
          />
          <div className="bank-contingent">
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                {translate("Past due over 30 days")}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                {ar.total > 0 ? `${fmt((overdue30Plus / ar.total) * 100, 1)}% ${translate("of total receivables")}` : "—"}
              </div>
            </div>
            <div className="num" style={{ fontWeight: 700, color: overdue30Plus > 0 ? "var(--warn)" : "var(--good)", whiteSpace: "nowrap" }}>
              {money(overdue30Plus)} QAR
            </div>
          </div>
        </>
      ) : (
        <p className="empty">{translate("Not connected")}</p>
      )}
    </Panel>
  );
}

async function OverdueInvoicesPanel({
  arPromise,
  language,
  more,
  company,
  year,
  m,
}: {
  arPromise: Promise<CombinedReceivables | null>;
  language: Language;
  more?: string;
  company?: string;
  year?: string;
  m?: string;
}) {
  const ar = await arPromise;
  const translate = translator(language);
  const count = ar?.overdueInvoices.length ?? 0;
  return (
    <Panel
      span={7}
      title={translate("Overdue invoices")}
      src={count ? `${count} ${translate("invoices")} · QAR` : undefined}
    >
      <div className="tw compact scroll">
        <table className="sticky-col sticky-head">
          <thead>
            <tr>
              <th>{translate("Invoice")}</th>
              <th>{translate("Account")}</th>
              <th>{translate("Due")}</th>
              <th className="n">{translate("Amount")}</th>
              <th className="n">{translate("Balance")}</th>
              <th>{translate("Status")}</th>
            </tr>
          </thead>
          <tbody>
            {count ? (
              (more ? ar!.overdueInvoices : ar!.overdueInvoices.slice(0, 10)).map((inv) => {
                const isSevere = inv.status === "Overdue" || inv.status === "Legal" || inv.status === "Over 90d";
                return (
                  <tr key={inv.key}>
                    <td className="mono">{inv.invoiceNo}</td>
                    <td>
                      <span style={{ color: "var(--ink)", fontWeight: 500 }}>{inv.accountName}</span>
                      {ar!.subsidiaryCount > 0 && inv.companyName ? (
                        <small style={{ display: "block", color: "var(--muted)" }}>{inv.companyName}</small>
                      ) : null}
                    </td>
                    <td className="mono">{inv.dueDate}</td>
                    <td className="n num" style={{ color: "var(--muted)" }}>{fmt(inv.amount)}</td>
                    <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(inv.balance)}</td>
                    <td><span className={`chip ${isSevere ? "bad" : "warn"} plain`}>{translate(inv.status)}</span></td>
                  </tr>
                );
              })
            ) : (
              <Empty cols={6} text={translate("Not connected")} />
            )}
          </tbody>
        </table>
      </div>
      {!more && count > 10 && (
        <Link className="btn sm" href={link("/finance", { company, year, m, more: "1" })} scroll={false} style={{ marginTop: 10 }}>
          {translate("Show more")} ({count - 10})
        </Link>
      )}
    </Panel>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("finance");

  // Kick off cached liquidity, payables, and receivables queries in parallel while P&L renders immediately.
  const bankPromise = latestBankPosition();
  const apPromise = latestSupplierAgeing();
  const arPromise = getCombinedReceivables({ overdueLimit: 25 });
  for (const promise of [bankPromise, apPromise, arPromise]) promise.catch(() => {});

  const [language, reports, { company, year, m, more }, allCompanies] = await Promise.all([
    getLanguage(),
    loadReports(),
    searchParams,
    listCompanies(),
  ]);
  const translate = translator(language);

  const companies = allCompanies.filter(
    (c) => c.active && !c.hidden && c.sector !== SECTOR.holding && years(reports, keyFor(c)).length,
  );
  const selected = companies.find((c) => String(c.id) === company);
  const isAll = !selected;
  const name = isAll ? translate("All companies") : selected?.name ?? translate("Company");
  const key = isAll ? companies.map(keyFor) : selected ? keyFor(selected) : [];
  const now = currentCalendarPeriod();
  const allYears = years(reports, key);
  const selectableYears = [...new Set([...allYears, now.year])].sort((a, b) => a - b);

  const yearChoice = year ?? String(now.year);
  const pickedYear =
    yearChoice === "all" ? undefined : selectableYears.includes(Number(yearChoice)) ? Number(yearChoice) : now.year;
  const rawM = Number(m);
  const pickedMonth =
    m === undefined || m === "all" ? undefined : Number.isInteger(rawM) && rawM >= 1 && rawM <= 12 ? rawM - 1 : now.month;
  const yearParam = pickedYear === undefined ? "all" : String(pickedYear);
  const monthParam = pickedMonth === undefined ? "all" : String(pickedMonth + 1);

  const am = (pickedYear ? [pickedYear] : allYears).map((y) => [y, report(reports, y, key)] as const);
  const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];
  const lastDataMonth = Math.max(0, ...am.flatMap(([, r]) => r.revenue.map((v, i) => (v || r.totalCost[i] ? i : 0))));
  const monthNames = pickedMonth === undefined ? MONTHS.slice(0, lastDataMonth + 1) : [MONTHS[pickedMonth]];
  const pick = (data: number[]) => (pickedMonth === undefined ? data.slice(0, lastDataMonth + 1) : [data[pickedMonth]]);

  const pnlRevenue = sum(am.flatMap(([, r]) => pick(r.revenue)));
  const pnlCost = sum(am.flatMap(([, r]) => pick(r.totalCost)));
  const netProfit = sum(am.flatMap(([, r]) => pick(r.net)));
  const netMargin = pnlRevenue > 0 ? (netProfit / pnlRevenue) * 100 : null;
  const periodLabel = `${monthNames[0]}${monthNames.length > 1 ? ` – ${monthNames.at(-1)}` : ""}`;

  // YoY comparison against the exact same month slice in the prior year (when a single year is selected and prior year exists)
  const priorYear = pickedYear !== undefined && allYears.includes(pickedYear - 1) ? pickedYear - 1 : null;
  const priorReport = priorYear !== null ? report(reports, priorYear, key) : null;
  const priorRev = priorReport ? sum(pick(priorReport.revenue)) : null;
  const priorCost = priorReport ? sum(pick(priorReport.totalCost)) : null;
  const priorNet = priorReport ? sum(pick(priorReport.net)) : null;
  const priorMargin = priorRev && priorRev > 0 && priorNet !== null ? (priorNet / priorRev) * 100 : null;

  const revYoY = priorRev ? pct(pnlRevenue, priorRev) : null;
  const costYoY = priorCost ? pct(pnlCost, priorCost) : null;
  const netYoY = priorNet ? pct(netProfit, priorNet) : null;
  const marginDiff = netMargin !== null && priorMargin !== null ? netMargin - priorMargin : null;

  const yoyLabel = (v: number | null) =>
    v === null ? undefined : `${v >= 0 ? "▲" : "▼"} ${fmt(Math.abs(v), 1)}% ${translate("vs")} ${priorYear}`;

  // Cost structure aggregated across selected years & months
  const costGroupMap = new Map<string, number>();
  for (const [, r] of am) {
    for (const [groupName, monthly] of r.costGroups) {
      const val = sum(pick(monthly));
      if (val > 0) costGroupMap.set(groupName, (costGroupMap.get(groupName) ?? 0) + val);
    }
  }
  const topCostGroups = [...costGroupMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  // Profitability by Company leaderboard (for the same year & month slice)
  const targetYears = pickedYear ? [pickedYear] : allYears;
  const companyRows = companies
    .map((c) => {
      const cKey = keyFor(c);
      const cAm = targetYears.map((y) => report(reports, y, cKey));
      const cRev = sum(cAm.flatMap((r) => pick(r.revenue)));
      const cCost = sum(cAm.flatMap((r) => pick(r.totalCost)));
      const cNet = sum(cAm.flatMap((r) => pick(r.net)));
      const cMargin = cRev > 0 ? (cNet / cRev) * 100 : null;
      const pNet = priorYear !== null ? sum(pick(report(reports, priorYear, cKey).net)) : null;
      const delta = pNet !== null && (pNet !== 0 || cNet !== 0) ? cNet - pNet : null;
      return { id: c.id, name: c.name, rev: cRev, cost: cCost, net: cNet, margin: cMargin, delta };
    })
    .filter((c) => c.rev !== 0 || c.cost !== 0 || c.net !== 0)
    .sort((a, b) => b.net - a.net);

  const lbRev = sum(companyRows.map((c) => c.rev));
  const lbCost = sum(companyRows.map((c) => c.cost));
  const lbNet = sum(companyRows.map((c) => c.net));
  const lbMargin = lbRev > 0 ? (lbNet / lbRev) * 100 : null;
  const lbDelta = priorYear !== null ? sum(companyRows.map((c) => c.delta ?? 0)) : null;

  const marginChip = (pctVal: number | null) => {
    if (pctVal === null) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = pctVal >= 10 ? "good" : pctVal >= 0 ? "warn" : "bad";
    return <span className={`chip ${cls} plain num`}>{fmt(pctVal, 1)}%</span>;
  };

  return (
    <>
      {/* Top Sub-Module Navigation */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <span className="note">{translate("Group Treasury, P&L & Collections")}</span>
        </div>
        <div className="bank-toolbar-right">
          <Link href="/finance/payables" className="btn" style={{ textDecoration: "none" }}>
            {translate("Payables →")}
          </Link>
          <Link href="/finance/banks" className="btn" style={{ textDecoration: "none" }}>
            {translate("Bank position →")}
          </Link>
          <Link href="/finance/pnl" className="btn primary" style={{ textDecoration: "none" }}>
            {translate("Monthly P&L by company →")}
          </Link>
        </div>
      </div>

      {/* Streaming CFO Attention Strip */}
      <Suspense fallback={null}>
        <FinanceAlertStrip bankPromise={bankPromise} arPromise={arPromise} language={language} />
      </Suspense>

      {/* ============================================================ */}
      {/* BAND 1: GROUP LIQUIDITY & WORKING CAPITAL (ALWAYS LIVE)      */}
      {/* ============================================================ */}
      <section className="fin-band">
        <div className="fin-band-head">
          <div className="fin-band-title">
            <span className="fin-band-bar good" aria-hidden="true" />
            <h2>{translate("Liquidity & working capital")}</h2>
            <span className="chip plain">{translate("Group-wide · Live")}</span>
          </div>
          <span className="note">{translate("Not affected by P&L filters below")}</span>
        </div>

        <Suspense
          fallback={
            <div className="kpis">
              <KpiSkeleton /><KpiSkeleton /><KpiSkeleton /><KpiSkeleton /><KpiSkeleton />
            </div>
          }
        >
          <LiquidityWorkingCapitalKpis
            bankPromise={bankPromise}
            arPromise={arPromise}
            apPromise={apPromise}
            language={language}
          />
        </Suspense>
      </section>

      {/* ============================================================ */}
      {/* BAND 2: PROFITABILITY & P&L (SCOPED BY COMPANY / YEAR / M)   */}
      {/* ============================================================ */}
      <section className="fin-band fin-band-sep">
        <div className="fin-band-head">
          <div className="fin-band-title">
            <span className="fin-band-bar" aria-hidden="true" />
            <h2>{translate("Profitability & P&L")}</h2>
            <span className="chip plain">
              {name} · {pickedYear ?? translate("All years")} · {periodLabel}
            </span>
          </div>

          <div className="bank-toolbar-right">
            <CompanySelect
              companies={companies}
              value={selected?.id ?? "all"}
              base={link("/finance", { year: yearParam, m: monthParam })}
              allLabel={translate("All companies")}
              label={translate("Company")}
            />
            <YearSelect
              years={selectableYears}
              value={pickedYear ?? "all"}
              base={link("/finance", { company, m: monthParam })}
              allLabel={translate("All years")}
            />
            <MonthSelect
              value={pickedMonth ?? "all"}
              max={11}
              names={MONTH_NAMES}
              partial={pickedYear === now.year ? now.month : undefined}
              year={pickedYear}
              base={link("/finance", { company, year: yearParam })}
              allLabel={translate("All months")}
            />
            <div className="tabs" role="group" aria-label={translate("Quick period")}>
              <Link
                href={link("/finance", { company, year: yearParam, m: "all" })}
                aria-pressed={pickedMonth === undefined}
                style={{ textDecoration: "none" }}
              >
                {translate("YTD")}
              </Link>
              <Link
                href={link("/finance", { company, year: yearParam, m: String(lastDataMonth + 1) })}
                aria-pressed={pickedMonth === lastDataMonth}
                style={{ textDecoration: "none" }}
              >
                {MONTHS[lastDataMonth]}
              </Link>
            </div>
          </div>
        </div>

        {/* 4 Filtered P&L KPIs with YoY Variance */}
        <div className="kpis">
          <Kpi
            label={translate("P&L revenue")}
            value={`${fmt(pnlRevenue / 1e6, 2)} M`}
            unit="QAR"
            delta={yoyLabel(revYoY) ?? periodLabel}
            up={revYoY !== null ? revYoY >= 0 : pnlRevenue > 0}
          />
          <Kpi
            label={translate("Total cost")}
            value={`${fmt(pnlCost / 1e6, 2)} M`}
            unit="QAR"
            delta={
              yoyLabel(costYoY) ??
              (pnlRevenue > 0 ? `${fmt((pnlCost / pnlRevenue) * 100, 1)}% ${translate("of revenue")}` : undefined)
            }
            up={costYoY !== null && revYoY !== null ? costYoY <= revYoY : undefined}
          />
          <Kpi
            label={translate("Net profit / loss")}
            value={`${fmt(netProfit / 1e6, 2)} M`}
            unit="QAR"
            delta={yoyLabel(netYoY) ?? name}
            up={netProfit >= 0 && (netYoY === null || netYoY >= 0)}
            href="/finance/pnl"
          />
          <Kpi
            label={translate("Net profit margin")}
            value={netMargin !== null ? `${fmt(netMargin, 1)}%` : "—"}
            delta={
              marginDiff !== null
                ? `${marginDiff >= 0 ? "▲ +" : "▼ "}${fmt(marginDiff, 1)} ${translate("pts vs")} ${priorYear}`
                : periodLabel
            }
            up={marginDiff !== null ? marginDiff >= 0 : (netMargin ?? 0) >= 0}
          />
        </div>

        <div className="grid">
          <Panel span={6} title={`${name} · ${translate("Revenue by year")}`} src={`QAR · ${periodLabel}`}>
            <MonthBars
              label={`${name} revenue by year`}
              months={monthNames}
              series={am.map(([y, r], i) => ({ name: String(y), color: COLORS[i % 4], data: pick(r.revenue) }))}
            />
          </Panel>

          <Panel span={6} title={`${name} · ${translate("Net profit / loss by year")}`} src={`QAR · ${periodLabel}`}>
            <MonthBars
              label={`${name} net profit or loss`}
              months={monthNames}
              series={am.map(([y, r], i) => ({ name: String(y), color: COLORS[i % 4], data: pick(r.net) }))}
            />
          </Panel>

          {/* Profitability by Company Leaderboard */}
          <Panel
            span={7}
            title={translate("Profitability by company")}
            src={
              !isAll ? (
                <Link href={link("/finance", { year: yearParam, m: monthParam })} className="bank-alert-link">
                  {translate("Reset to all companies")}
                </Link>
              ) : (
                `QAR · ${periodLabel}`
              )
            }
          >
            <div className="tw compact">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Company")}</th>
                    <th className="n">{translate("Revenue")}</th>
                    <th className="n">{translate("Total cost")}</th>
                    <th className="n">{translate("Net profit / loss")}</th>
                    <th className="n">{translate("Margin")}</th>
                    {priorYear !== null && <th className="n">{translate("YoY")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {companyRows.length === 0 ? (
                    <Empty cols={priorYear !== null ? 6 : 5} text={translate("No P&L data for this period")} />
                  ) : (
                    companyRows.map((c) => {
                      const active = selected?.id === c.id;
                      return (
                        <tr key={c.id} className={active ? "fin-row-active" : undefined}>
                          <td>
                            <Link
                              href={link("/finance", { company: String(c.id), year: yearParam, m: monthParam })}
                              className="bank-row-link"
                            >
                              <span>{c.name}</span>
                              {active && <span className="chip plain" style={{ fontSize: 10.5 }}>{translate("Filtered")}</span>}
                            </Link>
                          </td>
                          <td className="n num">{money(c.rev)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{money(c.cost)}</td>
                          <td className={`n num${c.net < 0 ? " down" : " up"}`} style={{ fontWeight: 600 }}>
                            {money(c.net)}
                          </td>
                          <td className="n">{marginChip(c.margin)}</td>
                          {priorYear !== null && (
                            <td className={`n num${c.delta !== null ? (c.delta >= 0 ? " up" : " down") : ""}`}>
                              {c.delta === null ? "—" : `${c.delta >= 0 ? "▲ " : "▼ "}${money(Math.abs(c.delta))}`}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {companyRows.length > 1 && (
                  <tfoot>
                    <tr>
                      <td>{translate("Group total")}</td>
                      <td className="n num">{money(lbRev)}</td>
                      <td className="n num">{money(lbCost)}</td>
                      <td className={`n num${lbNet < 0 ? " down" : " up"}`}>{money(lbNet)}</td>
                      <td className="n">{marginChip(lbMargin)}</td>
                      {priorYear !== null && (
                        <td className={`n num${lbDelta !== null ? (lbDelta >= 0 ? " up" : " down") : ""}`}>
                          {lbDelta === null ? "—" : `${lbDelta >= 0 ? "▲ " : "▼ "}${money(Math.abs(lbDelta))}`}
                        </td>
                      )}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Panel>

          {/* Cost Structure (% of Revenue) */}
          <Panel
            span={5}
            title={translate("Cost structure")}
            src={pnlRevenue > 0 ? translate("% of P&L revenue") : "QAR"}
          >
            {topCostGroups.length > 0 ? (
              <HBars
                rows={topCostGroups.map(([label, val]) => ({
                  l: label,
                  v: val,
                  after: pnlRevenue > 0 ? `${fmt((val / pnlRevenue) * 100, 1)}%` : undefined,
                }))}
                unit=" QAR"
              />
            ) : (
              <p className="empty">{translate("No cost breakdown for this period")}</p>
            )}
          </Panel>
        </div>
      </section>

      {/* ============================================================ */}
      {/* BAND 3: RECEIVABLES & COLLECTIONS (GROUP AR · LIVE)          */}
      {/* ============================================================ */}
      <section id="receivables-collections" className="fin-band fin-band-sep">
        <div className="fin-band-head">
          <div className="fin-band-title">
            <span className="fin-band-bar warn" aria-hidden="true" />
            <h2>{translate("Receivables & collections")}</h2>
            <span className="chip plain">{translate("Group AR · Live")}</span>
          </div>
        </div>

        <div className="grid">
          <Suspense fallback={<PanelSkeleton span={5} height={220} />}>
            <ReceivablesAgingPanel arPromise={arPromise} language={language} />
          </Suspense>

          <Suspense fallback={<PanelSkeleton span={7} height={220} />}>
            <OverdueInvoicesPanel
              arPromise={arPromise}
              language={language}
              more={more}
              company={company}
              year={year}
              m={m}
            />
          </Suspense>
        </div>
      </section>
    </>
  );
}
