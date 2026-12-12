import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { fmt, money } from "@/lib/format";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import {
  bankPositionKind,
  bankPositionSummary,
  bankPositionTrend,
  facilityAvailable,
  facilityGroupName,
  facilityUtilization,
  highUtilizationAlerts,
  type BankPositionKind,
} from "@/lib/bank-position";
import { bankPositionHistory, latestBankPosition } from "@/lib/bank-position-records";
import { BankTrendExplorer, type TrendMetric } from "@/components/bank-trend-explorer";
import { BankSelect } from "@/components/bank-controls";
import { BankFacilitiesTable, type FacilityScheduleRow } from "@/components/bank-facilities-table";
import { Kpi, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Bank position · One Transind" };

type Params = { tab?: string; bank?: string; range?: string; cat?: string };
const TABS = [
  ["overview", "Overview"],
  ["facilities", "Facilities"],
  ["trend", "Trend"],
] as const;
const RANGES = [
  ["7", "7D"],
  ["30", "30D"],
  ["all", "All"],
] as const;
const BANK_COLORS = ["var(--cyan)", "var(--brand)", "var(--warn)", "var(--good)", "var(--series-2)"];

export default function Page({ searchParams }: { searchParams: Promise<Params> }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

const compactDelta = (delta: number) => `${delta > 0 ? "▲" : "▼"} ${money(Math.abs(delta))}`;

// Amounts keep the sheet's sign in the DB (negative = owed to bank). All UI views display owed amounts as positive figures in clearly labeled columns.
async function Content({ searchParams }: { searchParams: Promise<Params> }) {
  await connection();
  await requireUser("finance");
  const params = await searchParams;
  const translate = translator(await getLanguage());
  const [{ asOf, rows: allRows }, historyRows] = await Promise.all([
    latestBankPosition(),
    bankPositionHistory(),
  ]);
  if (!asOf) {
    return <p className="empty">{translate("No bank position uploaded yet. Upload it under Admin, Company finance.")}</p>;
  }

  const allBanks = [...new Set(allRows.map((r) => r.bank))];
  const tab = TABS.find(([key]) => key === params.tab)?.[0] ?? "overview";
  const bank = allBanks.find((b) => b === params.bank) ?? null;
  const range = RANGES.find(([key]) => key === params.range)?.[0] ?? "30";
  const initialCat: "all" | BankPositionKind =
    params.cat === "borrowing" || params.cat === "cash" || params.cat === "guarantee" ? params.cat : "all";

  const rows = bank ? allRows.filter((r) => r.bank === bank) : allRows;
  const banks = bank ? [bank] : allBanks;

  const href = (next: Params) => {
    const query = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      tab,
      bank: bank ?? undefined,
      range: (next.tab ?? tab) === "trend" ? range : undefined,
      ...next,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) query.set(key, value);
    }
    return `/finance/banks?${query.toString()}`;
  };

  const summary = bankPositionSummary(rows);
  const alerts = highUtilizationAlerts(rows, 85);

  // Compute day-over-day movement from the cached history for KPI deltas
  const scopedHistory = bank ? historyRows.filter((r) => r.bank === bank) : historyRows;
  const recentTrend = bankPositionTrend(scopedHistory);
  const hasPrev = recentTrend.dates.length >= 2;
  const lastIdx = recentTrend.dates.length - 1;
  const prevDate = hasPrev ? recentTrend.dates[lastIdx - 1] : null;
  const cashDelta = hasPrev ? recentTrend.cash[lastIdx] - recentTrend.cash[lastIdx - 1] : null;
  const debtDelta = hasPrev ? recentTrend.borrowing[lastIdx] - recentTrend.borrowing[lastIdx - 1] : null;
  const netDelta = hasPrev ? recentTrend.netDebt[lastIdx] - recentTrend.netDebt[lastIdx - 1] : null;

  // Per-bank rollup sorted by highest funded borrowing first
  const bankRollups = banks
    .map((name) => {
      const mine = rows.filter((r) => r.bank === name);
      return { name, ...bankPositionSummary(mine) };
    })
    .sort((a, b) => b.borrowing - a.borrowing || b.cash - a.cash);

  // Funded debt structure grouped by facility type
  const debtGroupMap = new Map<string, { name: string; used: number; annualInterest: number; ratedUsed: number }>();
  for (const r of rows) {
    if (bankPositionKind(r) !== "borrowing") continue;
    const owed = Math.max(0, -r.used);
    if (owed <= 0) continue;
    const group = facilityGroupName(r.facility);
    const cur = debtGroupMap.get(group) ?? { name: group, used: 0, annualInterest: 0, ratedUsed: 0 };
    cur.used += owed;
    if (r.rate !== null) {
      cur.annualInterest += owed * r.rate;
      cur.ratedUsed += owed;
    }
    debtGroupMap.set(group, cur);
  }
  const debtGroups = [...debtGroupMap.values()].sort((a, b) => b.used - a.used);

  // Unified schedule rows for the Facilities tab
  const scheduleRows: FacilityScheduleRow[] = rows.map((r, idx) => {
    const kind = bankPositionKind(r);
    const amount = kind === "cash" ? r.used : Math.max(0, -r.used);
    return {
      id: `${r.bank}-${r.account}-${r.facility}-${idx}`,
      bank: r.bank,
      account: r.account,
      facility: r.facility,
      kind,
      creditLimit: r.creditLimit,
      amount,
      available: facilityAvailable(r),
      utilizationPct: facilityUtilization(r),
      rate: r.rate,
      annualCost: kind === "borrowing" && r.rate !== null && amount > 0 ? amount * r.rate : null,
    };
  });

  const utilChip = (pct: number | null) => {
    if (pct === null) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = pct >= 90 ? "bad" : pct >= 75 ? "warn" : "good";
    return <span className={`chip ${cls} plain num`}>{fmt(pct, 0)}%</span>;
  };

  return (
    <>
      {/* Compact Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <Link href="/finance" className="btn" style={{ textDecoration: "none" }}>
            {translate("‹ Finance")}
          </Link>
          <nav className="tabs" aria-label={translate("Bank position views")}>
            {TABS.map(([key, name]) => (
              <Link key={key} href={href({ tab: key, cat: undefined })} aria-pressed={tab === key} style={{ textDecoration: "none" }}>
                {translate(name)}
              </Link>
            ))}
          </nav>
        </div>

        <div className="bank-toolbar-right">
          <BankSelect
            banks={allBanks}
            value={bank}
            tab={tab}
            range={range}
            label={translate("Bank")}
            allLabel={translate("All banks")}
          />
          <span className="chip plain">
            {translate("As of")} {asOf}
          </span>
        </div>
      </div>

      {/* Headroom Risk Alert Banner */}
      {tab === "overview" && alerts.length > 0 && (
        <div className={`bank-alert${alerts[0].severity === "warn" ? " warn" : ""}`} role="status">
          <div className="bank-alert-msg">
            <span className={`chip ${alerts[0].severity} plain`}>
              {alerts[0].severity === "bad" ? translate("Critical") : translate("Tight")}
            </span>
            <span>
              <strong>{alerts[0].bank} · {alerts[0].facility}</strong>{" "}
              {translate("is at")}{" "}
              <strong className="num">{fmt(alerts[0].utilizationPct, 1)}%</strong>{" "}
              {translate("utilization")} ({money(alerts[0].available)} QAR {translate("remaining")}).
              {alerts.length > 1 && ` +${alerts.length - 1} ${translate("more above 85%")}`}
            </span>
          </div>
          <Link href={href({ tab: "facilities", cat: "borrowing" })} className="bank-alert-link">
            {translate("Inspect high-utilization lines")} →
          </Link>
        </div>
      )}

      {/* OVERVIEW TAB */}
      {tab === "overview" && (
        <>
          <div className="kpis">
            <Kpi
              label={translate("Cash at bank")}
              value={money(summary.cash)}
              unit="QAR"
              delta={cashDelta !== null && cashDelta !== 0 ? `${compactDelta(cashDelta)} ${translate("vs")} ${prevDate}` : undefined}
              up={cashDelta !== null ? cashDelta >= 0 : undefined}
            />
            <Kpi
              label={translate("Funded borrowing")}
              value={money(summary.borrowing)}
              unit="QAR"
              delta={
                summary.utilizationPct !== null
                  ? `${fmt(summary.utilizationPct, 1)}% ${translate("of limit")}${debtDelta !== null && debtDelta !== 0 ? ` · ${compactDelta(debtDelta)}` : ""}`
                  : debtDelta !== null && debtDelta !== 0
                    ? compactDelta(debtDelta)
                    : undefined
              }
              up={debtDelta !== null ? debtDelta <= 0 : (summary.utilizationPct ?? 0) < 85}
            />
            <Kpi
              label={translate("Net debt position")}
              value={money(summary.netDebt)}
              unit="QAR"
              delta={netDelta !== null && netDelta !== 0 ? `${compactDelta(netDelta)} ${translate("vs")} ${prevDate}` : translate("Borrowing − Cash")}
              up={netDelta !== null ? netDelta <= 0 : summary.netDebt <= 0}
            />
            <Kpi
              label={translate("Available headroom")}
              value={money(summary.availableRoom)}
              unit="QAR"
              delta={summary.borrowingLimit > 0 ? `${translate("of")} ${money(summary.borrowingLimit)} QAR ${translate("limit")}` : undefined}
              up
            />
            <Kpi
              label={translate("Avg. borrowing rate")}
              value={summary.wacd !== null ? `${fmt(summary.wacd, 2)}%` : "—"}
              delta={summary.annualInterest > 0 ? `${translate("Est.")} ${money(summary.annualInterest)} QAR / ${translate("yr")}` : undefined}
              up={summary.wacd !== null ? summary.wacd < 5.5 : undefined}
            />
          </div>

          <div className="grid">
            {/* Left: Funded Credit Utilization by Bank */}
            <Panel
              span={7}
              title={translate("Funded credit utilization by bank")}
              src={translate("Click a bank to inspect facilities")}
            >
              <div style={{ display: "grid", gap: 6 }}>
                {bankRollups.filter((b) => b.borrowing > 0 || b.borrowingLimit > 0).length === 0 ? (
                  <p className="empty">{translate("No funded borrowing facilities")}</p>
                ) : (
                  bankRollups
                    .filter((b) => b.borrowing > 0 || b.borrowingLimit > 0)
                    .map((b) => {
                      const pct = b.utilizationPct ?? 0;
                      const barCls = pct >= 90 ? "bad" : pct >= 75 ? "warn" : "";
                      return (
                        <Link
                          key={b.name}
                          href={href({ tab: "facilities", bank: b.name, cat: "borrowing" })}
                          className="bank-util-row"
                        >
                          <div className="bank-util-head">
                            <span style={{ fontWeight: 600, color: "var(--ink)" }}>{b.name}</span>
                            <span className="num" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                              <span>{money(b.borrowing)}</span>
                              {b.borrowingLimit > 0 && (
                                <span style={{ color: "var(--muted)" }}>/ {money(b.borrowingLimit)} QAR</span>
                              )}
                              {utilChip(b.utilizationPct)}
                            </span>
                          </div>
                          <div className="bank-util-track">
                            <div
                              className={`bank-util-fill ${barCls}`}
                              style={{ width: `${Math.min(100, Math.max(pct > 0 ? 2 : 0, pct))}%` }}
                            />
                          </div>
                        </Link>
                      );
                    })
                )}
              </div>
            </Panel>

            {/* Right: Debt Structure & Cost + Non-Funded Contingent Commitments */}
            <Panel
              span={5}
              title={translate("Debt structure & cost")}
              src={translate("Funded vs. non-funded")}
            >
              <div className="bank-mix-list">
                {debtGroups.length === 0 ? (
                  <p className="empty">{translate("No funded debt drawn")}</p>
                ) : (
                  debtGroups.map((g, i) => {
                    const share = summary.borrowing > 0 ? (g.used / summary.borrowing) * 100 : 0;
                    const rate = g.ratedUsed > 0 ? (g.annualInterest / g.ratedUsed) * 100 : null;
                    return (
                      <div key={g.name} className="bank-mix-row">
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <span
                            style={{
                              width: 9,
                              height: 9,
                              borderRadius: "50%",
                              background: BANK_COLORS[i % BANK_COLORS.length],
                              flex: "none",
                            }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, color: "var(--ink)" }}>{translate(g.name)}</div>
                            <div className="num" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                              {fmt(share, 1)}% {translate("of debt")}
                              {rate !== null ? ` · ${fmt(rate, 2)}% ${translate("avg")}` : ""}
                            </div>
                          </div>
                        </div>
                        <div className="num" style={{ textAlign: "end", flex: "none" }}>
                          <div style={{ fontWeight: 600, color: "var(--ink)" }}>{money(g.used)} QAR</div>
                          {g.annualInterest > 0 && (
                            <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                              {money(g.annualInterest)} / {translate("yr")}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="bank-contingent">
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                    {translate("Guarantees and letters of credit")}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                    {translate("Non-funded contingent commitments")}
                    {summary.guaranteeLimit > 0 && summary.guaranteeUtilizationPct !== null
                      ? ` · ${fmt(summary.guaranteeUtilizationPct, 0)}% ${translate("of")} ${money(summary.guaranteeLimit)}`
                      : ""}
                  </div>
                </div>
                <div className="num" style={{ fontWeight: 700, color: "var(--warn)", whiteSpace: "nowrap" }}>
                  {money(summary.guarantees)} QAR
                </div>
              </div>
            </Panel>

            {/* Full-width Bank-by-Bank Treasury Matrix */}
            <Panel
              span={12}
              title={translate("By bank")}
              src={translate("All amounts in QAR")}
            >
              <div className="tw">
                <table>
                  <thead>
                    <tr>
                      <th>{translate("Bank")}</th>
                      <th className="n">{translate("Cash at bank")}</th>
                      <th className="n">{translate("Funded borrowing")}</th>
                      <th className="n">{translate("Funded limit")}</th>
                      <th className="n">{translate("Headroom")}</th>
                      <th className="n">{translate("Utilization")}</th>
                      <th className="n">{translate("Avg rate")}</th>
                      <th className="n">{translate("Guarantees and letters of credit")}</th>
                      <th className="n">{translate("Debt share")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bankRollups.map((b) => {
                      const share = summary.borrowing > 0 ? (b.borrowing / summary.borrowing) * 100 : 0;
                      return (
                        <tr key={b.name}>
                          <td>
                            <Link href={href({ tab: "facilities", bank: b.name })} className="bank-row-link">
                              <span>{b.name}</span>
                              <span style={{ color: "var(--muted)" }} aria-hidden="true">›</span>
                            </Link>
                          </td>
                          <td className="n num up">{fmt(b.cash)}</td>
                          <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(b.borrowing)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>
                            {b.borrowingLimit > 0 ? fmt(b.borrowingLimit) : "—"}
                          </td>
                          <td className={`n num${b.utilizationPct !== null && b.utilizationPct >= 90 ? " down" : ""}`}>
                            {b.borrowingLimit > 0 ? fmt(b.availableRoom) : "—"}
                          </td>
                          <td className="n">{utilChip(b.utilizationPct)}</td>
                          <td className="n num">{b.wacd !== null ? `${fmt(b.wacd, 2)}%` : "—"}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{fmt(b.guarantees)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{fmt(share, 1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>{translate("Group total")}</td>
                      <td className="n num up">{fmt(summary.cash)}</td>
                      <td className="n num">{fmt(summary.borrowing)}</td>
                      <td className="n num">{summary.borrowingLimit > 0 ? fmt(summary.borrowingLimit) : "—"}</td>
                      <td className="n num">{summary.borrowingLimit > 0 ? fmt(summary.availableRoom) : "—"}</td>
                      <td className="n">{utilChip(summary.utilizationPct)}</td>
                      <td className="n num">{summary.wacd !== null ? `${fmt(summary.wacd, 2)}%` : "—"}</td>
                      <td className="n num">{fmt(summary.guarantees)}</td>
                      <td className="n num">100.0%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Panel>
          </div>
        </>
      )}

      {/* FACILITIES TAB */}
      {tab === "facilities" && (
        <Panel
          title={bank ? `${bank} · ${translate("Facilities")}` : translate("Facility schedule")}
          src={`${scheduleRows.length} ${translate("active lines")} · QAR`}
        >
          <BankFacilitiesTable
            rows={scheduleRows}
            initialCategory={initialCat}
            initialSort={initialCat === "borrowing" ? "util" : "util"}
            text={{
              all: translate("All"),
              borrowing: translate("Funded debt"),
              cash: translate("Cash"),
              guarantee: translate("Non-funded"),
              searchPlaceholder: translate("Search bank, account, facility..."),
              sortLabel: translate("Sort"),
              sortUtil: translate("Utilization (high → low)"),
              sortAmount: translate("Amount (high → low)"),
              sortRate: translate("Interest rate (high → low)"),
              sortBank: translate("Bank (A → Z)"),
              bankAccount: translate("Bank & account"),
              facility: translate("Facility"),
              type: translate("Class"),
              limit: translate("Limit"),
              amount: translate("Balance"),
              available: translate("Available"),
              utilization: translate("Utilization"),
              rate: translate("Rate"),
              annualCost: translate("Est. annual cost"),
              total: translate("Total"),
              empty: translate("No facilities match this filter"),
            }}
          />
        </Panel>
      )}

      {/* TREND TAB */}
      {tab === "trend" && (
        <TrendTab
          translate={translate}
          asOf={asOf}
          bank={bank}
          range={range}
          historyRows={historyRows}
          rangeLinks={RANGES.map(([key, label]) => ({
            key,
            label: translate(label),
            href: href({ tab: "trend", range: key }),
            active: range === key,
          }))}
        />
      )}
    </>
  );
}

function TrendTab({
  translate,
  asOf,
  bank,
  range,
  historyRows,
  rangeLinks,
}: {
  translate: ReturnType<typeof translator>;
  asOf: string;
  bank: string | null;
  range: string;
  historyRows: Awaited<ReturnType<typeof bankPositionHistory>>;
  rangeLinks: { key: string; label: string; href: string; active: boolean }[];
}) {
  const cutoff = range === "all" ? "" : new Date(Date.parse(asOf) - Number(range) * 86_400_000).toISOString().slice(0, 10);
  const history = historyRows.filter((r) => r.asOf >= cutoff && (!bank || r.bank === bank));
  const trend = bankPositionTrend(history);
  const caption = translate("The scale is zoomed in to show small changes.");
  const metrics: TrendMetric[] = [
    {
      key: "netDebt",
      label: translate("Net debt position"),
      note: `${translate("Funded borrowing minus cash held at banks.")} ${caption}`,
      color: "var(--brand)",
      values: trend.netDebt,
      upIsGood: false,
      startAtZero: false,
    },
    {
      key: "cash",
      label: translate("Cash at bank"),
      note: translate("Money held in the bank accounts on each report date, in QAR."),
      color: "var(--good)",
      values: trend.cash,
      upIsGood: true,
      startAtZero: true,
    },
    {
      key: "borrowing",
      label: translate("Funded borrowing"),
      note: `${translate("What the group owes the banks (overdrafts, LTR, DCF, loans).")} ${caption}`,
      color: "var(--bad)",
      values: trend.borrowing,
      upIsGood: false,
      startAtZero: false,
    },
    {
      key: "guarantees",
      label: translate("Guarantees and letters of credit"),
      note: `${translate("Commitments issued by the banks on the group's behalf.")} ${caption}`,
      color: "var(--warn)",
      values: trend.guarantees,
      upIsGood: false,
      startAtZero: false,
    },
    ...(bank
      ? []
      : trend.borrowingByBank
          .filter((b) => b.values.some((v) => v !== 0))
          .map(
            (b, i): TrendMetric => ({
              key: `bank-${b.bank}`,
              label: `${translate("Borrowing")}: ${b.bank}`,
              note: `${translate("Borrowing from this bank only.")} ${caption}`,
              color: BANK_COLORS[i % BANK_COLORS.length],
              values: b.values,
              upIsGood: false,
              startAtZero: false,
            }),
          )),
  ];

  const text = {
    zero: translate("Start the scale at zero"),
    table: translate("Values by date"),
    date: translate("Date"),
    value: translate("Amount (QAR)"),
    change: translate("Change"),
    noChange: translate("no change"),
    vs: translate("vs"),
    hint: translate("Hover over the chart, or use the left and right arrow keys, to see each date."),
  };

  return (
    <section className="panel">
      <header>
        <h2>{translate("Liquidity & debt trend")}</h2>
        <div className="tabs" role="group" aria-label={translate("Filter by dates")}>
          {rangeLinks.map((r) => (
            <Link key={r.key} href={r.href} aria-pressed={r.active} style={{ textDecoration: "none" }}>
              {r.label}
            </Link>
          ))}
        </div>
      </header>
      {trend.dates.length < 2 && (
        <p className="note" style={{ marginBottom: 10 }}>
          {translate("Only one report date in this period. Pick a longer period, or upload more dates.")}
        </p>
      )}
      <BankTrendExplorer dates={trend.dates} metrics={metrics} text={text} />
    </section>
  );
}
