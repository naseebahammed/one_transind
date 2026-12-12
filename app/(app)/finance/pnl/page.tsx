import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import { connection } from "next/server";
import { fmt, MONTHS, money, pct, sum } from "@/lib/format";
import { roundMoney } from "@/lib/money";
import { link } from "@/lib/url";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { keyFor, loadReports, plRows, report, years, type ReportRow } from "@/lib/reports";
import { listCompanies } from "@/lib/companies";
import { SECTOR } from "@/lib/org";
import { CompanySelect } from "@/components/CompanySelect";
import { YearSelect } from "@/components/YearSelect";
import { Kpi, Panel } from "@/components/ui";
import { PnlAccountTable } from "@/components/PnlAccountTable";
import { PnlMonthlyChart } from "@/components/pnl-monthly-chart";
import Link from "next/link";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Monthly P&L · One Transind" };

type Params = Promise<{ company?: string; year?: string; tab?: string }>;
const TABS = [
  ["statement", "Executive P&L"],
  ["accounts", "By account"],
  ["companies", "By company"],
] as const;

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={4} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("finance");
  const translate = translator(await getLanguage());
  const [reports, params, all] = await Promise.all([loadReports(), searchParams, listCompanies()]);
  const companies = all.filter(
    (c) =>
      c.active &&
      !c.hidden &&
      c.sector !== SECTOR.trading &&
      c.sector !== SECTOR.holding &&
      years(reports, keyFor(c)).length,
  );
  if (!companies.length) {
    return <p className="empty">{translate("No P&L has been loaded for any company yet.")}</p>;
  }

  const selected = companies.find((c) => String(c.id) === params.company);
  const currentYear = currentCalendarPeriod().year;
  const name = selected?.name ?? translate("All companies");
  const key = selected ? keyFor(selected) : companies.map(keyFor);
  const availableYears = years(reports, key);
  const ys = [...new Set([...availableYears, currentYear])].sort((a, b) => a - b);
  const picked = ys.includes(Number(params.year)) ? Number(params.year) : currentYear;
  const tab = TABS.find(([k]) => k === params.tab)?.[0] ?? "statement";
  const companyParam = selected ? String(selected.id) : "all";

  const rows = plRows(reports, picked, key);
  const summary = report(reports, picked, key);

  // Active month range (up to the last month with any revenue or cost, for fair YoY comparison)
  const lastActiveMonth = Math.max(
    0,
    ...summary.revenue.map((v, i) => (v !== 0 || summary.totalCost[i] !== 0 ? i : 0)),
  );
  const sliceActive = (arr: number[]) => arr.slice(0, lastActiveMonth + 1);

  const revenue = sum(summary.revenue);
  const costSigned = sum(summary.totalCost);
  const costAbs = Math.abs(costSigned);
  const net = sum(summary.net);
  const netMargin = revenue > 0 ? (net / revenue) * 100 : null;

  // YoY comparison over the same active months in the prior year
  const priorYear = availableYears.includes(picked - 1) ? picked - 1 : null;
  const priorSummary = priorYear !== null ? report(reports, priorYear, key) : null;
  const priorRev = priorSummary ? sum(sliceActive(priorSummary.revenue)) : null;
  const priorCostAbs = priorSummary ? Math.abs(sum(sliceActive(priorSummary.totalCost))) : null;
  const priorNet = priorSummary ? sum(sliceActive(priorSummary.net)) : null;
  const priorMargin = priorRev && priorRev > 0 && priorNet !== null ? (priorNet / priorRev) * 100 : null;

  const revYoY = priorRev ? pct(revenue, priorRev) : null;
  const costYoY = priorCostAbs ? pct(costAbs, priorCostAbs) : null;
  const netYoY = priorNet ? pct(net, priorNet) : null;
  const marginDiff = netMargin !== null && priorMargin !== null ? netMargin - priorMargin : null;

  const yoyText = (v: number | null) =>
    v === null ? undefined : `${v >= 0 ? "▲" : "▼"} ${fmt(Math.abs(v), 1)}% ${translate("vs")} ${priorYear}`;

  // Group rows by main account -> sub account
  const groups = new Map<string, ReportRow[]>();
  for (const r of rows) groups.set(r.main, [...(groups.get(r.main) ?? []), r]);
  const bySub = (list: ReportRow[]) =>
    [
      ...list.reduce(
        (by, r) =>
          by.set(
            r.sub,
            (by.get(r.sub) ?? Array(12).fill(0)).map((v, i) => roundMoney(v + r.m[i])),
          ),
        new Map<string, number[]>(),
      ),
    ].map(([sub, m]) => ({ sub, m }));

  const accountGroups = [...groups].map(([main, list]) => ({
    main,
    kind: (list[0].sign ?? (main === "REVENUE" ? 1 : -1)) > 0 ? ("revenue" as const) : ("cost" as const),
    rows: bySub(list).filter((r) => sum(r.m.map(Math.abs))),
  }));

  // P&L Bridge: Revenue -> Top Cost Groups -> Net Profit
  const costBridge = accountGroups
    .filter((g) => g.kind === "cost")
    .map((g) => ({
      name: g.main,
      val: Math.abs(sum(g.rows.flatMap((r) => r.m))),
    }))
    .filter((g) => g.val > 0)
    .sort((a, b) => b.val - a.val)
    .slice(0, 5);

  const activeIndices = MONTHS.map((_, i) => i).filter(
    (i) => summary.revenue[i] !== 0 || summary.totalCost[i] !== 0,
  );
  const peakIdx = activeIndices.length
    ? activeIndices.reduce((best, i) => (summary.net[i] > summary.net[best] ? i : best), activeIndices[0])
    : null;
  const lowIdx = activeIndices.length
    ? activeIndices.reduce((worst, i) => (summary.net[i] < summary.net[worst] ? i : worst), activeIndices[0])
    : null;

  // Company comparison table rows
  const companyComparison = companies
    .map((c) => {
      const cKey = keyFor(c);
      const s = report(reports, picked, cKey);
      const cRev = sum(s.revenue);
      const cCost = Math.abs(sum(s.totalCost));
      const cNet = sum(s.net);
      const cMargin = cRev > 0 ? (cNet / cRev) * 100 : null;
      const pNet = priorYear !== null ? sum(sliceActive(report(reports, priorYear, cKey).net)) : null;
      const delta = pNet !== null && (pNet !== 0 || cNet !== 0) ? cNet - pNet : null;
      return { id: c.id, name: c.name, rev: cRev, cost: cCost, net: cNet, margin: cMargin, delta };
    })
    .filter((c) => c.rev !== 0 || c.cost !== 0 || c.net !== 0)
    .sort((a, b) => b.net - a.net);

  const compTotRev = sum(companyComparison.map((c) => c.rev));
  const compTotCost = sum(companyComparison.map((c) => c.cost));
  const compTotNet = sum(companyComparison.map((c) => c.net));
  const compTotMargin = compTotRev > 0 ? (compTotNet / compTotRev) * 100 : null;
  const compTotDelta = priorYear !== null ? sum(companyComparison.map((c) => c.delta ?? 0)) : null;

  const marginChip = (val: number | null) => {
    if (val === null) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = val >= 10 ? "good" : val >= 0 ? "warn" : "bad";
    return <span className={`chip ${cls} plain num`}>{fmt(val, 1)}%</span>;
  };

  const summaryLine = (label: string, m: number[], opts?: { strong?: boolean; isPct?: boolean }) => {
    const total = sum(m);
    const pctOfRev = revenue > 0 ? (Math.abs(total) / revenue) * 100 : null;
    return (
      <tr className={opts?.strong ? "tot" : undefined}>
        <td>{label}</td>
        {m.map((v, i) => {
          if (opts?.isPct) {
            const hasVal = summary.revenue[i] > 0;
            return (
              <td key={i} className={`n num${hasVal && v < 0 ? " down" : ""}`} style={{ color: hasVal ? undefined : "var(--muted)" }}>
                {hasVal ? `${fmt(v, 1)}%` : "–"}
              </td>
            );
          }
          return (
            <td key={i} className={`n num${v < 0 ? " down" : ""}`}>
              {v ? fmt(v) : "–"}
            </td>
          );
        })}
        <td className={`n num${opts?.isPct ? (netMargin !== null && netMargin < 0 ? " down" : "") : total < 0 ? " down" : ""}`}>
          {opts?.isPct ? (netMargin !== null ? `${fmt(netMargin, 1)}%` : "–") : fmt(total)}
        </td>
        <td className="n num" style={{ color: "var(--muted)" }}>
          {opts?.isPct || pctOfRev === null ? "–" : `${fmt(pctOfRev, 1)}%`}
        </td>
      </tr>
    );
  };

  const monthlyMargins = MONTHS.map((_, i) =>
    summary.revenue[i] > 0 ? (summary.net[i] / summary.revenue[i]) * 100 : 0,
  );

  return (
    <div className="c12" style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
      {/* Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <Link href="/finance" className="btn" style={{ textDecoration: "none" }}>
            {translate("‹ Finance")}
          </Link>
          <nav className="tabs" aria-label={translate("P&L views")}>
            {TABS.map(([keyTab, label]) => (
              <Link
                key={keyTab}
                href={link("/finance/pnl", { company: companyParam, year: String(picked), tab: keyTab })}
                aria-pressed={tab === keyTab}
                style={{ textDecoration: "none" }}
              >
                {translate(label)}
              </Link>
            ))}
          </nav>
        </div>

        <div className="bank-toolbar-right">
          <CompanySelect
            companies={companies}
            value={selected?.id ?? "all"}
            base={link("/finance/pnl", { year: String(picked), tab })}
            allLabel={translate("All companies")}
            label={translate("Company")}
          />
          <YearSelect
            years={ys}
            value={picked}
            base={link("/finance/pnl", { company: companyParam, tab })}
          />
          <Link href="/finance/pnl-trading" className="btn" style={{ textDecoration: "none" }}>
            {translate("Trading P&L →")}
          </Link>
        </div>
      </div>

      {/* 4-Card YoY P&L KPI Ribbon */}
      <div className="kpis">
        <Kpi
          label={`${translate("Revenue")} ${picked}`}
          value={`${fmt(revenue / 1e6, 2)} M`}
          unit="QAR"
          delta={yoyText(revYoY) ?? name}
          up={revYoY !== null ? revYoY >= 0 : revenue > 0}
        />
        <Kpi
          label={`${translate("Total cost")} ${picked}`}
          value={`${fmt(costAbs / 1e6, 2)} M`}
          unit="QAR"
          delta={
            yoyText(costYoY) ??
            (revenue > 0 ? `${fmt((costAbs / revenue) * 100, 1)}% ${translate("of revenue")}` : undefined)
          }
          up={costYoY !== null && revYoY !== null ? costYoY <= revYoY : undefined}
        />
        <Kpi
          label={translate("Net profit / loss")}
          value={`${fmt(net / 1e6, 2)} M`}
          unit="QAR"
          delta={yoyText(netYoY) ?? (netMargin !== null ? `${fmt(netMargin, 1)}% ${translate("of revenue")}` : undefined)}
          up={net >= 0 && (netYoY === null || netYoY >= 0)}
        />
        <Kpi
          label={translate("Net profit margin")}
          value={netMargin !== null ? `${fmt(netMargin, 1)}%` : "—"}
          delta={
            marginDiff !== null
              ? `${marginDiff >= 0 ? "▲ +" : "▼ "}${fmt(marginDiff, 1)} ${translate("pts vs")} ${priorYear}`
              : `${MONTHS[0]}–${MONTHS[lastActiveMonth]}`
          }
          up={marginDiff !== null ? marginDiff >= 0 : (netMargin ?? 0) >= 0}
        />
      </div>

      {/* TAB 1: EXECUTIVE P&L */}
      {tab === "statement" && (
        <div className="grid">
          <Panel
            span={7}
            title={`${name} · ${translate("Monthly revenue, cost & margin")}`}
            src={`${picked} · QAR`}
          >
            <PnlMonthlyChart
              year={picked}
              revenue={summary.revenue}
              totalCost={summary.totalCost}
              net={summary.net}
            />
          </Panel>

          <Panel
            span={5}
            title={translate("P&L bridge")}
            src={translate("Revenue → Cost groups → Net")}
          >
            <div style={{ display: "grid", gap: 8 }}>
              <div className="bank-util-row" style={{ padding: "2px 0" }}>
                <div className="bank-util-head">
                  <span style={{ fontWeight: 600, color: "var(--ink)" }}>{translate("Revenue")}</span>
                  <span className="num">
                    <strong>{money(revenue)}</strong> <span style={{ color: "var(--muted)" }}>(100.0%)</span>
                  </span>
                </div>
                <div className="bank-util-track">
                  <div className="bank-util-fill" style={{ width: revenue > 0 ? "100%" : "0%" }} />
                </div>
              </div>

              {costBridge.map((g) => {
                const share = revenue > 0 ? (g.val / revenue) * 100 : 0;
                return (
                  <div key={g.name} className="bank-util-row" style={{ padding: "2px 0" }}>
                    <div className="bank-util-head">
                      <span style={{ color: "var(--text)" }}>{g.name}</span>
                      <span className="num">
                        <span>−{money(g.val)}</span>{" "}
                        <span style={{ color: "var(--muted)" }}>({fmt(share, 1)}%)</span>
                      </span>
                    </div>
                    <div className="bank-util-track">
                      <div
                        className="bank-util-fill warn"
                        style={{ width: `${Math.min(100, Math.max(share > 0 ? 2 : 0, share))}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="bank-util-row" style={{ padding: "4px 0 0" }}>
                <div className="bank-util-head">
                  <span style={{ fontWeight: 700, color: "var(--ink)" }}>{translate("Net profit / loss")}</span>
                  <span className={`num ${net < 0 ? "down" : "up"}`} style={{ fontWeight: 700 }}>
                    {money(net)}{" "}
                    <span style={{ color: "var(--muted)", fontWeight: 500 }}>
                      ({netMargin !== null ? `${fmt(netMargin, 1)}%` : "—"})
                    </span>
                  </span>
                </div>
                <div className="bank-util-track">
                  <div
                    className={`bank-util-fill ${net < 0 ? "bad" : ""}`}
                    style={{
                      width: `${Math.min(100, Math.max(netMargin !== null ? Math.abs(netMargin) : 0, 2))}%`,
                      background: net < 0 ? "var(--bad)" : "var(--good)",
                    }}
                  />
                </div>
              </div>
            </div>

            {peakIdx !== null && lowIdx !== null && (
              <div className="bank-contingent" style={{ fontSize: 12 }}>
                <div>
                  <span style={{ color: "var(--muted)" }}>{translate("Peak")}: </span>
                  <strong className="num up">
                    {MONTHS[peakIdx]} ({money(summary.net[peakIdx])})
                  </strong>
                </div>
                <div>
                  <span style={{ color: "var(--muted)" }}>{translate("Lowest")}: </span>
                  <strong className={`num ${summary.net[lowIdx] < 0 ? "down" : ""}`}>
                    {MONTHS[lowIdx]} ({money(summary.net[lowIdx])})
                  </strong>
                </div>
              </div>
            )}
          </Panel>

          <Panel
            span={12}
            title={`${name} · ${translate("Monthly P&L summary")} ${picked}`}
            src={
              <Link
                href={link("/finance/pnl", { company: companyParam, year: String(picked), tab: "accounts" })}
                className="bank-alert-link"
              >
                {translate("Open full account ledger")} →
              </Link>
            }
          >
            <div className="tw">
              <table className="pl">
                <thead>
                  <tr>
                    <th>{translate("Summary")}</th>
                    {MONTHS.map((m) => (
                      <th key={m} className="n">{m}</th>
                    ))}
                    <th className="n">{translate("Total")}</th>
                    <th className="n">% Rev</th>
                  </tr>
                </thead>
                <tbody>
                  {summaryLine(translate("Revenue"), summary.revenue)}
                  {summaryLine(translate("Total cost"), summary.totalCost)}
                  {summaryLine(translate("Net profit / loss"), summary.net, { strong: true })}
                  {summaryLine(translate("Net margin %"), monthlyMargins, { isPct: true })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 2: BY ACCOUNT */}
      {tab === "accounts" && (
        <Panel
          span={12}
          title={`${name} · ${translate("By account")} ${picked}`}
          src={translate("Revenue positive, costs negative · QAR")}
        >
          <PnlAccountTable groups={accountGroups} monthlyRevenue={summary.revenue} />
        </Panel>
      )}

      {/* TAB 3: BY COMPANY */}
      {tab === "companies" && (
        <Panel
          span={12}
          title={`${translate("P&L by company")} · ${picked}`}
          src={translate("Click a company to inspect its monthly P&L")}
        >
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>{translate("Company")}</th>
                  <th className="n">{translate("Revenue")}</th>
                  <th className="n">{translate("Total cost")}</th>
                  <th className="n">{translate("Net profit / loss")}</th>
                  <th className="n">{translate("Net margin")}</th>
                  {priorYear !== null && <th className="n">{translate("YoY profit")}</th>}
                </tr>
              </thead>
              <tbody>
                {companyComparison.map((c) => {
                  const isCur = selected?.id === c.id;
                  return (
                    <tr key={c.id} className={isCur ? "fin-row-active" : undefined}>
                      <td>
                        <Link
                          href={link("/finance/pnl", { company: String(c.id), year: String(picked), tab: "statement" })}
                          className="bank-row-link"
                        >
                          <span>{c.name}</span>
                          <span style={{ color: "var(--muted)" }} aria-hidden="true">›</span>
                        </Link>
                      </td>
                      <td className="n num">{fmt(c.rev)}</td>
                      <td className="n num" style={{ color: "var(--muted)" }}>{fmt(c.cost)}</td>
                      <td className={`n num${c.net < 0 ? " down" : " up"}`} style={{ fontWeight: 600 }}>
                        {fmt(c.net)}
                      </td>
                      <td className="n">{marginChip(c.margin)}</td>
                      {priorYear !== null && (
                        <td className={`n num${c.delta !== null ? (c.delta >= 0 ? " up" : " down") : ""}`}>
                          {c.delta === null ? "—" : `${c.delta >= 0 ? "▲ " : "▼ "}${money(Math.abs(c.delta))}`}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              {companyComparison.length > 1 && (
                <tfoot>
                  <tr>
                    <td>{translate("Group total")}</td>
                    <td className="n num">{fmt(compTotRev)}</td>
                    <td className="n num">{fmt(compTotCost)}</td>
                    <td className={`n num${compTotNet < 0 ? " down" : " up"}`}>{fmt(compTotNet)}</td>
                    <td className="n">{marginChip(compTotMargin)}</td>
                    {priorYear !== null && (
                      <td className={`n num${compTotDelta !== null ? (compTotDelta >= 0 ? " up" : " down") : ""}`}>
                        {compTotDelta === null ? "—" : `${compTotDelta >= 0 ? "▲ " : "▼ "}${money(Math.abs(compTotDelta))}`}
                      </td>
                    )}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
