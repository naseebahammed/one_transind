import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { fmt, money } from "@/lib/format";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { bankPositionKind, bankPositionTrend } from "@/lib/bank-position";
import { bankPositionHistory, latestBankPosition } from "@/lib/bank-position-records";
import { BankTrendExplorer, type TrendMetric } from "@/components/bank-trend-explorer";
import { Kpi } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Bank position · One Transind" };

type Params = { tab?: string; bank?: string; range?: string };
const TABS = [["overview", "Overview"], ["trend", "Trend"], ["facilities", "Facilities"]] as const;
const RANGES = [["7", "Last 7 days"], ["30", "Last 30 days"], ["all", "All dates"]] as const;
const BANK_COLORS = ["var(--cyan)", "var(--brand)", "var(--warn)", "var(--good)", "var(--series-2)"];

export default function Page({ searchParams }: { searchParams: Promise<Params> }) {
  return <Suspense fallback={<PageSkeleton kpis={4} panels={2} />}><Content searchParams={searchParams} /></Suspense>;
}

// Amounts keep the sheet's sign: a negative figure is owed to the bank. The screen shows owed amounts as positive numbers in their own columns.
async function Content({ searchParams }: { searchParams: Promise<Params> }) {
  await connection();
  await requireUser("finance");
  const params = await searchParams;
  const translate = translator(await getLanguage());
  const { asOf, rows: allRows } = await latestBankPosition();
  if (!asOf) return <p className="empty">No bank position uploaded yet. Upload it under Admin, Company finance.</p>;

  // The address holds the choices (tab, bank, date range), so a view can be bookmarked or sent to someone. Anything unknown falls back to the default.
  const allBanks = [...new Set(allRows.map((r) => r.bank))];
  const tab = TABS.find(([key]) => key === params.tab)?.[0] ?? "overview";
  const bank = allBanks.find((b) => b === params.bank) ?? null;
  const range = RANGES.find(([key]) => key === params.range)?.[0] ?? "30";
  const rows = bank ? allRows.filter((r) => r.bank === bank) : allRows;
  const banks = bank ? [bank] : allBanks;
  const href = (next: Params) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ tab, bank, range: tab === "trend" ? range : undefined, ...next })) if (value) query.set(key, value);
    return `/finance/banks?${query}`;
  };

  const total = (kind: ReturnType<typeof bankPositionKind>, items = rows) => items.filter((r) => bankPositionKind(r) === kind).reduce((sum, r) => sum + r.used, 0);
  const room = rows.filter((r) => bankPositionKind(r) === "borrowing" && (r.available ?? 0) > 0).reduce((sum, r) => sum + (r.available ?? 0), 0);

  return (
    <>
      <p><Link href="/finance" className="btn" style={{ textDecoration: "none" }}>{translate("‹ Finance")}</Link></p>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 28px", marginBottom: 14 }}>
        <nav className="tabs" aria-label={translate("Bank position views")}>
          {TABS.map(([key, name]) => <Link key={key} href={href({ tab: key, range: key === "trend" ? range : undefined })} aria-pressed={tab === key}>{translate(name)}</Link>)}
        </nav>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="note" style={{ margin: 0 }}>{translate("Bank")}</span>
          <div className="tabs" role="group" aria-label={translate("Filter by bank")}>
            <Link href={href({ bank: undefined })} aria-pressed={!bank}>{translate("All banks")}</Link>
            {allBanks.map((b) => <Link key={b} href={href({ bank: b })} aria-pressed={bank === b}>{b}</Link>)}
          </div>
        </div>
        {tab === "trend" && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="note" style={{ margin: 0 }}>{translate("Period")}</span>
            <div className="tabs" role="group" aria-label={translate("Filter by dates")}>
              {RANGES.map(([key, name]) => <Link key={key} href={href({ range: key })} aria-pressed={range === key}>{translate(name)}</Link>)}
            </div>
          </div>
        )}
      </div>
      <p className="note">{translate("As of")} {asOf}{bank ? ` · ${bank}` : ""}</p>

      {tab === "overview" && (
        <>
          <div className="kpis">
            <Kpi label={translate("Cash at bank")} value={`${money(total("cash"))} QAR`} />
            <Kpi label={translate("Borrowing")} value={`${money(-total("borrowing"))} QAR`} />
            <Kpi label={translate("Guarantees and letters of credit")} value={`${money(-total("guarantee"))} QAR`} />
            <Kpi label={translate("Unused borrowing room")} value={`${money(room)} QAR`} />
          </div>
          <section className="panel">
            <header><h2>{translate("By bank")}</h2></header>
            <div className="tw scroll"><table>
              <thead><tr><th>{translate("Bank")}</th><th>{translate("Cash at bank")}</th><th>{translate("Borrowing")}</th><th>{translate("Guarantees and letters of credit")}</th></tr></thead>
              <tbody>{banks.map((name) => { const mine = rows.filter((r) => r.bank === name); return <tr key={name}><td>{name}</td><td>{fmt(total("cash", mine))}</td><td>{fmt(-total("borrowing", mine))}</td><td>{fmt(-total("guarantee", mine))}</td></tr>; })}</tbody>
            </table></div>
          </section>
        </>
      )}

      {tab === "trend" && <TrendTab translate={translate} asOf={asOf} bank={bank} range={range} />}

      {tab === "facilities" && banks.map((name) => {
        const accounts = [...new Set(rows.filter((r) => r.bank === name).map((r) => r.account))];
        return (
          <section key={name} className="panel">
            <header><h2>{name}</h2></header>
            <div className="tw scroll"><table>
              <thead><tr><th>{translate("Account")}</th><th>{translate("Facility")}</th><th>{translate("Limit")}</th><th>{translate("Rate")}</th><th>{translate("Balance")}</th><th>{translate("Available")}</th></tr></thead>
              <tbody>{accounts.flatMap((account) => rows.filter((r) => r.bank === name && r.account === account).map((r, i) => (
                <tr key={`${account}-${r.facility}-${i}`}><td>{i === 0 ? account : ""}</td><td>{r.facility}</td><td>{r.creditLimit === null ? "—" : fmt(r.creditLimit)}</td>
                  <td>{r.rate === null ? "—" : `${fmt(r.rate * 100, 2)}%`}</td><td>{fmt(r.used)}</td><td>{r.available === null ? "—" : fmt(r.available)}</td></tr>
              )))}</tbody>
            </table></div>
          </section>
        );
      })}
    </>
  );
}

// Only the Trend tab asks for the history, so the other tabs stay as light as before.
async function TrendTab({ translate, asOf, bank, range }: { translate: ReturnType<typeof translator>; asOf: string; bank: string | null; range: string }) {
  const cutoff = range === "all" ? "" : new Date(Date.parse(asOf) - Number(range) * 86_400_000).toISOString().slice(0, 10);
  const history = (await bankPositionHistory()).filter((r) => r.asOf >= cutoff && (!bank || r.bank === bank));
  const trend = bankPositionTrend(history);
  const caption = translate("The scale is zoomed in to show small changes.");
  const metrics: TrendMetric[] = [
    { key: "cash", label: translate("Cash at bank"), note: translate("Money held in the bank accounts on each report date, in QAR."), color: "var(--good)", values: trend.cash, upIsGood: true, startAtZero: true },
    { key: "borrowing", label: translate("Borrowing"), note: `${translate("What the group owes the banks (overdrafts, LTR, DCF, loans).")} ${caption}`, color: "var(--bad)", values: trend.borrowing, upIsGood: false, startAtZero: false },
    { key: "guarantees", label: translate("Guarantees and letters of credit"), note: `${translate("Commitments issued by the banks on the group's behalf.")} ${caption}`, color: "var(--warn)", values: trend.guarantees, upIsGood: false, startAtZero: false },
    ...(bank ? [] : trend.borrowingByBank.filter((b) => b.values.some((v) => v !== 0)).map((b, i): TrendMetric => ({ key: `bank-${b.bank}`, label: `${translate("Borrowing")}: ${b.bank}`, note: `${translate("Borrowing from this bank only.")} ${caption}`, color: BANK_COLORS[i % BANK_COLORS.length], values: b.values, upIsGood: false, startAtZero: false }))),
  ];
  const text = { zero: translate("Start the scale at zero"), table: translate("Values by date"), date: translate("Date"), value: translate("Amount (QAR)"), change: translate("Change"), noChange: translate("no change"), vs: translate("vs"), hint: translate("Hover over the chart, or use the left and right arrow keys, to see each date.") };
  return (
    <section className="panel">
      <header><h2>{translate("Trend")}</h2></header>
      {trend.dates.length < 2 && <p className="note">{translate("Only one report date in this period. Pick a longer period, or upload more dates.")}</p>}
      <BankTrendExplorer dates={trend.dates} metrics={metrics} text={text} />
    </section>
  );
}
