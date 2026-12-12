import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { fmt, money } from "@/lib/format";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { latestSupplierAgeing } from "@/lib/supplier-ageing-records";
import { supplierAgeingSummary } from "@/lib/supplier-ageing";
import {
  PayablesLedgerTable,
  type PayableCreditorRow,
  type PayablesFilter,
} from "@/components/payables-ledger-table";
import { Kpi, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Payables · One Transind" };

type Params = { tab?: string; filter?: string };
const TABS = [
  ["overview", "Overview"],
  ["ledger", "Supplier ledger"],
  ["advances", "Advances"],
] as const;

export default function Page({ searchParams }: { searchParams: Promise<Params> }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

// The ERP stores what we owe as negative numbers; all UI views show owed amounts as positive figures in clearly labeled columns.
async function Content({ searchParams }: { searchParams: Promise<Params> }) {
  await connection();
  await requireUser("finance");
  const params = await searchParams;
  const translate = translator(await getLanguage());
  const { asOf, rows } = await latestSupplierAgeing();
  if (!asOf) {
    return (
      <p className="empty">
        {translate("No supplier ageing uploaded yet. Upload it under Admin, Company finance.")}
      </p>
    );
  }

  const tab = TABS.find(([key]) => key === params.tab)?.[0] ?? "overview";
  const initialFilter: PayablesFilter =
    params.filter === "over90" || params.filter === "over180" || params.filter === "over1yr"
      ? params.filter
      : "all";

  const href = (next: Params) => {
    const query = new URLSearchParams();
    const merged: Record<string, string | undefined> = { tab, ...next };
    for (const [k, v] of Object.entries(merged)) {
      if (v) query.set(k, v);
    }
    return `/finance/payables?${query.toString()}`;
  };

  const summary = supplierAgeingSummary(rows);

  const creditorRows: PayableCreditorRow[] = rows
    .filter((r) => r.total < 0)
    .sort((a, b) => a.total - b.total)
    .map((r) => {
      const b1To30 = -r.days1To30;
      const b31To60 = -r.days31To60;
      const b61To90 = -r.days61To90;
      const b91To120 = -r.days91To120;
      const b121To180 = -r.days121To180;
      const b181To360 = -r.days181To360;
      const overOneYear = -r.overOneYear;
      const over90 = Math.max(0, b91To120 + b121To180 + b181To360 + overOneYear);
      const over180 = Math.max(0, b181To360 + overOneYear);
      return {
        accountNo: r.accountNo,
        name: r.name,
        b1To30,
        b31To60,
        b61To90,
        b91To120,
        b121To180,
        b181To360,
        overOneYear: Math.max(0, overOneYear),
        over90,
        over180,
        total: -r.total,
      };
    });

  const advanceRows = rows
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
    .map((r) => ({
      accountNo: r.accountNo,
      name: r.name,
      recent: r.days1To30 + r.days31To60 + r.days61To90,
      aged: r.days91To120 + r.days121To180 + r.days181To360 + r.overOneYear,
      total: r.total,
    }));

  const maxBucket = Math.max(1, ...summary.buckets.map((b) => Math.max(0, b.amount)));
  const top5 = creditorRows.slice(0, 5);
  const top10 = creditorRows.slice(0, 10);

  const riskChip = (r: PayableCreditorRow) => {
    if (r.overOneYear > 0) return <span className="chip bad plain">{translate("> 1 year")}</span>;
    if (r.over180 > 0) return <span className="chip bad plain">{translate("> 180d")}</span>;
    if (r.over90 > 0) return <span className="chip warn plain">{translate("> 90d")}</span>;
    return <span className="chip good plain">{translate("Current")}</span>;
  };

  return (
    <>
      {/* Compact Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <Link href="/finance" className="btn" style={{ textDecoration: "none" }}>
            {translate("‹ Finance")}
          </Link>
          <nav className="tabs" aria-label={translate("Payables views")}>
            {TABS.map(([key, label]) => (
              <Link
                key={key}
                href={href({ tab: key, filter: undefined })}
                aria-pressed={tab === key}
                style={{ textDecoration: "none" }}
              >
                {translate(label)}
              </Link>
            ))}
          </nav>
        </div>

        <div className="bank-toolbar-right">
          <span className="chip plain">
            {translate("As of")} {asOf}
          </span>
        </div>
      </div>

      {/* Aged AP Risk Banner */}
      {tab === "overview" && summary.overOneYear > 0 && (
        <div className="bank-alert" role="status">
          <div className="bank-alert-msg">
            <span className="chip bad plain">{translate("Aged AP")}</span>
            <span>
              <strong className="num">{money(summary.overOneYear)} QAR</strong> ({fmt(summary.overOneYearPct, 1)}%){" "}
              {translate("is aged over 1 year across")}{" "}
              <strong className="num">{summary.overOneYearCount}</strong>{" "}
              {translate("supplier accounts.")}
            </span>
          </div>
          <Link href={href({ tab: "ledger", filter: "over1yr" })} className="bank-alert-link">
            {translate("Inspect > 1 year balances")} →
          </Link>
        </div>
      )}

      {/* 5-Card CFO AP KPI Ribbon */}
      <div className="kpis">
        <Kpi
          label={translate("Owed to suppliers")}
          value={money(summary.totalOwed)}
          unit="QAR"
          delta={`${fmt(summary.creditorCount)} ${translate("creditor accounts")}`}
        />
        <Kpi
          label={translate("Aged over 90 days")}
          value={money(summary.over90)}
          unit="QAR"
          delta={`${fmt(summary.over90Pct, 1)}% ${translate("of total AP")}`}
          up={summary.over90Pct < 25}
        />
        <Kpi
          label={translate("Over 1 year")}
          value={money(summary.overOneYear)}
          unit="QAR"
          delta={`${fmt(summary.overOneYearPct, 1)}% · ${summary.overOneYearCount} ${translate("suppliers")}`}
          up={summary.overOneYearPct < 10}
        />
        <Kpi
          label={translate("Advances paid")}
          value={money(summary.advances)}
          unit="QAR"
          delta={`${fmt(summary.advanceCount)} ${translate("debit accounts")}`}
          up
          href={href({ tab: "advances", filter: undefined })}
        />
        <Kpi
          label={translate("Net payables")}
          value={money(summary.netPayables)}
          unit="QAR"
          delta={translate("Owed − Advances")}
        />
      </div>

      {/* OVERVIEW TAB */}
      {tab === "overview" && (
        <div className="grid">
          {/* Left: 7-Bucket Aging Profile */}
          <Panel
            span={7}
            title={translate("Payables aging profile")}
            src={translate("Click any bucket to filter ledger")}
          >
            <div style={{ display: "grid", gap: 6 }}>
              {summary.buckets.map((b) => {
                const barW = b.amount > 0 ? Math.max(2, (b.amount / maxBucket) * 100) : 0;
                const fillCls = b.severity === "bad" ? "bad" : b.severity === "warn" ? "warn" : "";
                return (
                  <Link
                    key={b.key}
                    href={href({ tab: "ledger", filter: b.filterKey })}
                    className="bank-util-row"
                  >
                    <div className="bank-util-head">
                      <span style={{ fontWeight: 600, color: "var(--ink)" }}>{translate(b.label)}</span>
                      <span className="num" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <span>{money(b.amount)} QAR</span>
                        <span style={{ color: "var(--muted)" }}>({fmt(b.sharePct, 1)}%)</span>
                      </span>
                    </div>
                    <div className="bank-util-track">
                      <div className={`bank-util-fill ${fillCls}`} style={{ width: `${Math.min(100, barW)}%` }} />
                    </div>
                  </Link>
                );
              })}
            </div>
          </Panel>

          {/* Right: Top Creditor Concentration */}
          <Panel
            span={5}
            title={translate("Top creditor concentration")}
            src={`${translate("Top 5")} = ${fmt(summary.top5SharePct, 1)}%`}
          >
            <div className="bank-mix-list">
              {top5.length === 0 ? (
                <p className="empty">{translate("No supplier balances")}</p>
              ) : (
                top5.map((r) => {
                  const share = summary.totalOwed > 0 ? (r.total / summary.totalOwed) * 100 : 0;
                  return (
                    <div key={r.accountNo} className="bank-mix-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {r.name}
                        </div>
                        <div className="num" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          {fmt(share, 1)}% {translate("of AP")}
                          {r.overOneYear > 0 && (
                            <span className="down"> · {money(r.overOneYear)} {translate("> 1 yr")}</span>
                          )}
                        </div>
                      </div>
                      <div className="num" style={{ fontWeight: 600, color: "var(--ink)", whiteSpace: "nowrap" }}>
                        {money(r.total)} QAR
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <Link
              href={href({ tab: "advances", filter: undefined })}
              className="bank-contingent"
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                  {translate("Supplier advances to reconcile")}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                  {summary.advanceCount} {translate("accounts with positive debit balances")}
                </div>
              </div>
              <div className="num up" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                {money(summary.advances)} QAR ›
              </div>
            </Link>
          </Panel>

          {/* Full-width Largest Supplier Balances Table */}
          <Panel
            span={12}
            title={translate("Largest supplier balances")}
            src={
              <Link href={href({ tab: "ledger", filter: undefined })} className="bank-alert-link">
                {translate("View full supplier ledger")} ({creditorRows.length}) →
              </Link>
            }
          >
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Supplier")}</th>
                    <th className="n">1–60d</th>
                    <th className="n">61–180d</th>
                    <th className="n">181–360d</th>
                    <th className="n">{translate("Over 1 year")}</th>
                    <th className="n">{translate("Owed (QAR)")}</th>
                    <th className="n">{translate("AP share")}</th>
                    <th className="n">{translate("Risk")}</th>
                  </tr>
                </thead>
                <tbody>
                  {top10.map((r) => {
                    const b1To60 = r.b1To30 + r.b31To60;
                    const b61To180 = r.b61To90 + r.b91To120 + r.b121To180;
                    const share = summary.totalOwed > 0 ? (r.total / summary.totalOwed) * 100 : 0;
                    return (
                      <tr key={r.accountNo}>
                        <td>
                          <div style={{ fontWeight: 600, color: "var(--ink)" }}>{r.name}</div>
                          <div className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>{r.accountNo}</div>
                        </td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{b1To60 ? fmt(b1To60) : "—"}</td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{b61To180 ? fmt(b61To180) : "—"}</td>
                        <td className="n num" style={{ color: r.b181To360 > 0 ? "var(--warn)" : "var(--muted)" }}>
                          {r.b181To360 ? fmt(r.b181To360) : "—"}
                        </td>
                        <td className={`n num${r.overOneYear > 0 ? " down" : ""}`} style={{ fontWeight: r.overOneYear > 0 ? 600 : 400 }}>
                          {r.overOneYear ? fmt(r.overOneYear) : "—"}
                        </td>
                        <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(r.total)}</td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{fmt(share, 1)}%</td>
                        <td className="n">{riskChip(r)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>{translate("All creditors")} ({summary.creditorCount})</td>
                    <td className="n num">{fmt(summary.buckets[0].amount + summary.buckets[1].amount)}</td>
                    <td className="n num">{fmt(summary.buckets[2].amount + summary.buckets[3].amount + summary.buckets[4].amount)}</td>
                    <td className="n num" style={{ color: "var(--warn)" }}>{fmt(summary.buckets[5].amount)}</td>
                    <td className="n num down">{fmt(summary.overOneYear)}</td>
                    <td className="n num">{fmt(summary.totalOwed)}</td>
                    <td className="n num">100.0%</td>
                    <td className="n" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {/* SUPPLIER LEDGER TAB */}
      {tab === "ledger" && (
        <Panel
          title={translate("Supplier ledger")}
          src={`${creditorRows.length} ${translate("creditors")} · QAR`}
        >
          <PayablesLedgerTable
            rows={creditorRows}
            initialFilter={initialFilter}
            initialSort={initialFilter === "over1yr" ? "over1yr" : initialFilter === "over90" || initialFilter === "over180" ? "over90" : "total"}
            text={{
              all: translate("All creditors"),
              over90: translate("Over 90 days"),
              over180: translate("Over 180 days"),
              over1yr: translate("Over 1 year"),
              searchPlaceholder: translate("Search supplier or account no..."),
              sortLabel: translate("Sort"),
              sortTotal: translate("Total owed (high → low)"),
              sortOver1yr: translate("Over 1 year (high → low)"),
              sortOver90: translate("Over 90 days (high → low)"),
              sortName: translate("Supplier name (A → Z)"),
              supplier: translate("Supplier"),
              totalOwed: translate("Total owed"),
              risk: translate("Risk"),
              riskCurrent: translate("Current"),
              riskOver90: translate("> 90d"),
              riskOver180: translate("> 180d"),
              riskOver1yr: translate("> 1 year"),
              total: translate("Total"),
              showAll: translate("Show remaining"),
              empty: translate("No suppliers match this filter"),
            }}
          />
        </Panel>
      )}

      {/* ADVANCES TAB */}
      {tab === "advances" && (
        <Panel
          title={translate("Advances paid to suppliers")}
          src={`${advanceRows.length} ${translate("accounts")} · ${money(summary.advances)} QAR`}
        >
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>{translate("Account no")}</th>
                  <th>{translate("Supplier")}</th>
                  <th className="n">{translate("Recent (1–90d)")}</th>
                  <th className="n">{translate("Aged (>90d)")}</th>
                  <th className="n">{translate("Advance balance (QAR)")}</th>
                </tr>
              </thead>
              <tbody>
                {advanceRows.length === 0 ? (
                  <tr><td colSpan={5} className="empty">{translate("No supplier advances on file")}</td></tr>
                ) : (
                  advanceRows.map((r) => (
                    <tr key={r.accountNo}>
                      <td className="mono" style={{ color: "var(--muted)" }}>{r.accountNo}</td>
                      <td style={{ fontWeight: 600, color: "var(--ink)" }}>{r.name}</td>
                      <td className="n num" style={{ color: "var(--muted)" }}>{r.recent ? fmt(r.recent) : "—"}</td>
                      <td className="n num" style={{ color: r.aged > 0 ? "var(--warn)" : "var(--muted)" }}>
                        {r.aged ? fmt(r.aged) : "—"}
                      </td>
                      <td className="n num up" style={{ fontWeight: 600 }}>{fmt(r.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {advanceRows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2}>{translate("Total advances")} ({advanceRows.length})</td>
                    <td className="n num">{fmt(advanceRows.reduce((s, r) => s + r.recent, 0))}</td>
                    <td className="n num">{fmt(advanceRows.reduce((s, r) => s + r.aged, 0))}</td>
                    <td className="n num up">{fmt(summary.advances)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
