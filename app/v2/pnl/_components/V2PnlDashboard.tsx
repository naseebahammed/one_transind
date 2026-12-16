"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { link } from "@/lib/url";
import { MONTH_NAMES, formatCompact, formatNumber } from "../../trading-distribution/_lib/format";
import { ChartCanvas } from "../../trading-distribution/_components/ChartCanvas";
import { DataTable, numCol, type TableColumn } from "../../trading-distribution/_components/DataTable";
import { KpiGrid, type KpiItem } from "../../trading-distribution/_components/KpiGrid";

export type PnlTabId = "statement" | "accounts" | "companies";

export interface PnlAccountRow {
  sub: string;
  m: number[];
}

export interface PnlAccountGroup {
  main: string;
  kind: "revenue" | "cost";
  rows: PnlAccountRow[];
}

export interface PnlCompanyRow {
  id: number;
  name: string;
  rev: number;
  cost: number;
  net: number;
  margin: number | null;
  delta: number | null;
}

export interface V2PnlDashboardProps {
  companies: { id: number; name: string }[];
  selectedCompanyId: number | null;
  companyName: string;
  years: number[];
  pickedYear: number;
  priorYear: number | null;
  initialTab: PnlTabId;
  lastActiveMonth: number;
  summary: {
    revenue: number[];
    totalCost: number[];
    net: number[];
  };
  kpis: {
    revenue: number;
    costAbs: number;
    net: number;
    netMargin: number | null;
    revYoY: number | null;
    costYoY: number | null;
    netYoY: number | null;
    marginDiff: number | null;
    peakIdx: number | null;
    lowIdx: number | null;
  };
  costBridge: { name: string; val: number }[];
  accountGroups: PnlAccountGroup[];
  companyComparison: PnlCompanyRow[];
  companyTotals: {
    rev: number;
    cost: number;
    net: number;
    margin: number | null;
    delta: number | null;
  };
}

const VIEW_TABS: readonly [PnlTabId, string][] = [
  ["statement", "Executive P&L"],
  ["accounts", "By account"],
  ["companies", "By company"],
];

const ACCOUNT_SECTIONS = [
  ["revenue", "Revenue", "Total revenue"],
  ["cost", "Costs", "Total costs"],
] as const;

const PNL_MONTHLY_OPTIONS: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
    y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => `${v}%` } },
    x: { grid: { display: false } },
  },
};

const PNL_BRIDGE_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx: { raw: unknown }) => ` ${formatNumber(Number(ctx.raw))} QAR`,
      },
    },
  },
  scales: {
    x: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
    y: { grid: { display: false } },
  },
};

function sumNums(arr: number[]): number {
  let t = 0;
  for (const v of arr) t += v;
  return t;
}

function MarginTag({ value }: { value: number | null }) {
  if (value === null || !Number.isFinite(value)) return <span style={{ color: "var(--mut)" }}>–</span>;
  const cls = value >= 10 ? "t-grn" : value >= 0 ? "t-amb" : "t-red";
  return <span className={`tag ${cls}`}>{value.toFixed(1)}%</span>;
}

function formatYoY(val: number | null, priorYear: number | null): string | undefined {
  if (val === null || priorYear === null || !Number.isFinite(val)) return undefined;
  return `${val >= 0 ? "▲" : "▼"} ${Math.abs(val).toFixed(1)}% vs ${priorYear}`;
}

export function V2PnlDashboard({
  companies,
  selectedCompanyId,
  companyName,
  years,
  pickedYear,
  priorYear,
  initialTab,
  lastActiveMonth,
  summary,
  kpis,
  costBridge,
  accountGroups,
  companyComparison,
  companyTotals,
}: V2PnlDashboardProps) {
  const router = useRouter();
  const [tab, setTab] = useState<PnlTabId>(initialTab);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set());
  const [acctSearch, setAcctSearch] = useState("");
  const [acctMode, setAcctMode] = useState<"qar" | "pct">("qar");

  const companyParam = selectedCompanyId !== null ? String(selectedCompanyId) : "all";

  function switchTab(next: PnlTabId) {
    setTab(next);
    const nextUrl = link("/v2/pnl", { company: companyParam, year: String(pickedYear), tab: next });
    window.history.replaceState(null, "", nextUrl);
  }

  function navigateTo(nextCompany: string, nextYear: number, nextTab: PnlTabId = tab) {
    router.push(link("/v2/pnl", { company: nextCompany, year: String(nextYear), tab: nextTab }));
  }

  const kpiItems = useMemo<KpiItem[]>(() => {
    const revSub = formatYoY(kpis.revYoY, priorYear) ?? companyName;
    const costRatio = kpis.revenue > 0 ? `${((kpis.costAbs / kpis.revenue) * 100).toFixed(1)}% of revenue` : "";
    const costSub = formatYoY(kpis.costYoY, priorYear)
      ? `${formatYoY(kpis.costYoY, priorYear)}${costRatio ? ` · ${costRatio}` : ""}`
      : costRatio;
    const netSub =
      formatYoY(kpis.netYoY, priorYear) ??
      (kpis.netMargin !== null ? `${kpis.netMargin.toFixed(1)}% of revenue` : "");
    const marginSub =
      kpis.marginDiff !== null && priorYear !== null
        ? `${kpis.marginDiff >= 0 ? "▲ +" : "▼ "}${kpis.marginDiff.toFixed(1)} pts vs ${priorYear}`
        : `${MONTH_NAMES[0]}–${MONTH_NAMES[lastActiveMonth]}`;

    const items: KpiItem[] = [
      {
        label: `Revenue (${pickedYear})`,
        value: `${formatCompact(kpis.revenue)} QAR`,
        sub: revSub,
      },
      {
        label: `Total cost (${pickedYear})`,
        value: `${formatCompact(kpis.costAbs)} QAR`,
        sub: costSub,
      },
      {
        label: "Net profit / loss",
        value: `${formatCompact(kpis.net)} QAR`,
        sub: netSub,
        tone: kpis.net >= 0 ? "pos" : "neg",
      },
      {
        label: "Net profit margin",
        value: kpis.netMargin !== null ? `${kpis.netMargin.toFixed(1)}%` : "–",
        sub: marginSub,
        tone: kpis.netMargin === null ? "" : kpis.netMargin >= 10 ? "pos" : kpis.netMargin >= 0 ? "warn" : "neg",
      },
    ];

    if (kpis.peakIdx !== null && kpis.lowIdx !== null) {
      items.push({
        label: "Peak net month",
        value: `${MONTH_NAMES[kpis.peakIdx]} · ${formatCompact(summary.net[kpis.peakIdx])}`,
        sub: `Lowest: ${MONTH_NAMES[kpis.lowIdx]} (${formatCompact(summary.net[kpis.lowIdx])})`,
        tone: summary.net[kpis.peakIdx] >= 0 ? "pos" : "neg",
      });
    }

    return items;
  }, [kpis, priorYear, companyName, pickedYear, lastActiveMonth, summary.net]);

  const monthlyChartData = useMemo(() => {
    const absCost = summary.totalCost.map((v) => Math.abs(v));
    const marginSeries = MONTH_NAMES.map((_, i) =>
      summary.revenue[i] > 0 ? Number(((summary.net[i] / summary.revenue[i]) * 100).toFixed(2)) : null,
    );
    return {
      labels: [...MONTH_NAMES],
      datasets: [
        { label: "Revenue", backgroundColor: "#2f5fd0", data: summary.revenue },
        { label: "Total cost", backgroundColor: "#b0b8c4", data: absCost },
        {
          type: "line",
          label: "Net margin %",
          yAxisID: "y1",
          borderColor: "#12a594",
          backgroundColor: "#12a594",
          tension: 0.2,
          data: marginSeries,
        },
      ],
    };
  }, [summary]);

  const bridgeChartData = useMemo(() => {
    const labels = ["Revenue", ...costBridge.map((g) => g.name), "Net profit / loss"];
    const data = [kpis.revenue, ...costBridge.map((g) => g.val), kpis.net];
    const backgroundColor = [
      "#2f5fd0",
      ...costBridge.map(() => "#e19a1a"),
      kpis.net >= 0 ? "#1f9d55" : "#d64545",
    ];
    return {
      labels,
      datasets: [{ label: "QAR", data, backgroundColor }],
    };
  }, [costBridge, kpis.revenue, kpis.net]);

  const monthlyMargins = useMemo(
    () => MONTH_NAMES.map((_, i) => (summary.revenue[i] > 0 ? (summary.net[i] / summary.revenue[i]) * 100 : null)),
    [summary],
  );

  const companyColumns = useMemo<TableColumn<PnlCompanyRow>[]>(() => {
    const cols: TableColumn<PnlCompanyRow>[] = [
      { header: "Company", left: true, value: (c) => c.name },
      numCol("Revenue", (c) => c.rev),
      numCol("Total cost", (c) => c.cost),
      numCol("Net profit / loss", (c) => c.net, (v) => (
        <span className={v < 0 ? "neg" : "pos"} style={{ fontWeight: 600 }}>
          {formatNumber(v)}
        </span>
      )),
      {
        header: "Net margin",
        value: (c) => c.margin ?? Number.NaN,
        render: (c) => <MarginTag value={c.margin} />,
      },
    ];
    if (priorYear !== null) {
      cols.push(
        numCol(
          `YoY profit vs ${priorYear}`,
          (c) => c.delta ?? Number.NaN,
          (v, row) =>
            row.delta === null ? (
              <span style={{ color: "var(--mut)" }}>–</span>
            ) : (
              <span className={v >= 0 ? "pos" : "neg"}>
                {v >= 0 ? "+" : ""}
                {formatNumber(v)}
              </span>
            ),
        ),
      );
    }
    return cols;
  }, [priorYear]);

  const allGroupsOpen = openGroups.size === accountGroups.length && accountGroups.length > 0;
  const trimmedSearch = acctSearch.trim().toLowerCase();

  function toggleGroup(main: string) {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (!next.delete(main)) next.add(main);
      return next;
    });
  }

  function formatAcctCell(val: number, monthIdx: number | null): string {
    if (acctMode === "pct") {
      const denom = monthIdx !== null ? summary.revenue[monthIdx] : kpis.revenue;
      if (!denom) return "–";
      return `${((val / denom) * 100).toFixed(1)}%`;
    }
    return val ? formatNumber(val) : "–";
  }

  return (
    <div>
      <div className="note">
        <b>Monthly P&amp;L</b> — {companyName} · {pickedYear} (QAR).{" "}
        {priorYear !== null
          ? `YoY comparison covers ${MONTH_NAMES[0]}–${MONTH_NAMES[lastActiveMonth]} against ${priorYear}.`
          : `Active period: ${MONTH_NAMES[0]}–${MONTH_NAMES[lastActiveMonth]}.`}
      </div>

      <div className="ctl">
        <div className="bar-presets" role="group" aria-label="P&L views">
          <span className="bar-section-label">View</span>
          {VIEW_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`preset-btn ${tab === id ? "on" : ""}`}
              onClick={() => switchTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <label>
          Company
          <select
            value={companyParam}
            onChange={(e) => navigateTo(e.target.value, pickedYear)}
          >
            <option value="all">All companies ({companies.length})</option>
            {companies.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Year
          <select
            value={pickedYear}
            onChange={(e) => navigateTo(companyParam, Number(e.target.value))}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      <KpiGrid items={kpiItems} />

      {tab === "statement" && (
        <>
          <div className="grid">
            <div className="card">
              <h3>
                {companyName} — Monthly revenue, cost &amp; net margin ({pickedYear})
              </h3>
              <ChartCanvas type="bar" data={monthlyChartData} options={PNL_MONTHLY_OPTIONS} />
            </div>

            <div className="card">
              <h3>
                P&amp;L bridge — Revenue, top cost groups &amp; net ({pickedYear})
              </h3>
              <ChartCanvas type="bar" data={bridgeChartData} options={PNL_BRIDGE_OPTIONS} />
              {kpis.peakIdx !== null && kpis.lowIdx !== null && (
                <div className="note" style={{ marginBottom: 0, marginTop: 8 }}>
                  Peak month: <b className="pos">{MONTH_NAMES[kpis.peakIdx]} ({formatCompact(summary.net[kpis.peakIdx])} QAR)</b>
                  {" · "}
                  Lowest: <b className={summary.net[kpis.lowIdx] < 0 ? "neg" : ""}>{MONTH_NAMES[kpis.lowIdx]} ({formatCompact(summary.net[kpis.lowIdx])} QAR)</b>
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="v2td-card-head">
              <h3>
                {companyName} — Monthly P&amp;L summary ({pickedYear}, QAR)
              </h3>
              <button type="button" className="b" onClick={() => switchTab("accounts")}>
                Open account ledger →
              </button>
            </div>
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th className="l">Line item</th>
                    {MONTH_NAMES.map((m) => (
                      <th key={m}>{m}</th>
                    ))}
                    <th>Total</th>
                    <th>% Rev</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="l">Revenue</td>
                    {summary.revenue.map((v, i) => (
                      <td key={i}>{v ? formatNumber(v) : "–"}</td>
                    ))}
                    <td>{formatNumber(kpis.revenue)}</td>
                    <td style={{ color: "var(--mut)" }}>{kpis.revenue > 0 ? "100.0%" : "–"}</td>
                  </tr>
                  <tr>
                    <td className="l">Total cost</td>
                    {summary.totalCost.map((v, i) => (
                      <td key={i} className={v < 0 ? "neg" : undefined}>
                        {v ? formatNumber(v) : "–"}
                      </td>
                    ))}
                    <td className={sumNums(summary.totalCost) < 0 ? "neg" : undefined}>
                      {formatNumber(sumNums(summary.totalCost))}
                    </td>
                    <td style={{ color: "var(--mut)" }}>
                      {kpis.revenue > 0 ? `${((kpis.costAbs / kpis.revenue) * 100).toFixed(1)}%` : "–"}
                    </td>
                  </tr>
                  <tr className="v2td-tot-row">
                    <td className="l">Net profit / loss</td>
                    {summary.net.map((v, i) => (
                      <td key={i} className={v < 0 ? "neg" : v > 0 ? "pos" : undefined}>
                        {v ? formatNumber(v) : "–"}
                      </td>
                    ))}
                    <td className={kpis.net < 0 ? "neg" : "pos"}>{formatNumber(kpis.net)}</td>
                    <td style={{ color: "var(--mut)" }}>
                      {kpis.netMargin !== null ? `${kpis.netMargin.toFixed(1)}%` : "–"}
                    </td>
                  </tr>
                  <tr>
                    <td className="l" style={{ color: "var(--mut)" }}>Net margin %</td>
                    {monthlyMargins.map((v, i) => (
                      <td
                        key={i}
                        className={v !== null && v < 0 ? "neg" : undefined}
                        style={v === null ? { color: "var(--mut)" } : undefined}
                      >
                        {v !== null ? `${v.toFixed(1)}%` : "–"}
                      </td>
                    ))}
                    <td className={kpis.netMargin !== null && kpis.netMargin < 0 ? "neg" : undefined}>
                      {kpis.netMargin !== null ? `${kpis.netMargin.toFixed(1)}%` : "–"}
                    </td>
                    <td style={{ color: "var(--mut)" }}>–</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === "accounts" && (
        <div className="card">
          <div className="v2td-card-head">
            <h3>
              {companyName} — Account ledger ({pickedYear})
              <span className="note" style={{ fontWeight: 400, marginLeft: 8 }}>
                Revenue positive, costs negative · QAR
              </span>
            </h3>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <input
                type="search"
                className="srch"
                style={{ marginBottom: 0 }}
                value={acctSearch}
                onChange={(e) => setAcctSearch(e.target.value)}
                placeholder="Search main or sub account…"
                aria-label="Search main or sub account"
              />
              <button
                type="button"
                className={`b ${acctMode === "qar" ? "on" : ""}`}
                onClick={() => setAcctMode("qar")}
              >
                QAR
              </button>
              <button
                type="button"
                className={`b ${acctMode === "pct" ? "on" : ""}`}
                onClick={() => setAcctMode("pct")}
              >
                % of revenue
              </button>
              <button
                type="button"
                className="b"
                onClick={() =>
                  setOpenGroups(allGroupsOpen ? new Set() : new Set(accountGroups.map((g) => g.main)))
                }
              >
                {allGroupsOpen ? "Collapse all" : "Expand all"}
              </button>
            </div>
          </div>

          <div className="tw" style={{ maxHeight: 620 }}>
            <table>
              <thead>
                <tr>
                  <th className="l">Account</th>
                  {MONTH_NAMES.map((m) => (
                    <th key={m}>{m}</th>
                  ))}
                  <th>Total</th>
                  <th>% Rev</th>
                </tr>
              </thead>
              {ACCOUNT_SECTIONS.map(([kind, title, totalLabel]) => {
                const list = accountGroups.filter((g) => g.kind === kind);
                if (!list.length) return null;

                const filtered = list
                  .map((g) => {
                    if (!trimmedSearch) return g;
                    const mainHit = g.main.toLowerCase().includes(trimmedSearch);
                    const rows = mainHit
                      ? g.rows
                      : g.rows.filter((r) => r.sub.toLowerCase().includes(trimmedSearch));
                    return { ...g, rows };
                  })
                  .filter((g) => g.rows.length > 0);

                if (!filtered.length) return null;

                const monthly = Array.from({ length: 12 }, (_, i) =>
                  sumNums(filtered.flatMap((g) => g.rows.map((r) => r.m[i]))),
                );
                const secTotal = sumNums(monthly);

                return [
                  <tbody key={`${kind}-sec`}>
                    <tr className="v2td-sec-row">
                      <td className="l" colSpan={15}>
                        {title}
                      </td>
                    </tr>
                  </tbody>,
                  ...filtered.map((g) => {
                    const months = Array.from({ length: 12 }, (_, i) => sumNums(g.rows.map((r) => r.m[i])));
                    const grpTotal = sumNums(months);
                    const isOpen = openGroups.has(g.main) || Boolean(trimmedSearch);
                    return (
                      <tbody key={g.main}>
                        <tr className="v2td-grp-row click" onClick={() => toggleGroup(g.main)}>
                          <td className="l">
                            <span className="v2td-tree-arrow" aria-hidden="true">
                              {isOpen ? "▾" : "▸"}
                            </span>
                            {g.main}{" "}
                            <span style={{ color: "var(--mut)", fontWeight: 400 }}>({g.rows.length})</span>
                          </td>
                          {months.map((v, i) => (
                            <td key={i} className={v < 0 ? "neg" : undefined}>
                              {formatAcctCell(v, i)}
                            </td>
                          ))}
                          <td className={grpTotal < 0 ? "neg" : undefined}>{formatAcctCell(grpTotal, null)}</td>
                          <td style={{ color: "var(--mut)" }}>
                            {kpis.revenue > 0 ? `${((Math.abs(grpTotal) / kpis.revenue) * 100).toFixed(1)}%` : "–"}
                          </td>
                        </tr>
                        {isOpen &&
                          g.rows.map((r) => {
                            const rowTotal = sumNums(r.m);
                            return (
                              <tr key={r.sub}>
                                <td className="l" style={{ paddingLeft: 26, color: "var(--mut)" }}>
                                  {r.sub}
                                </td>
                                {r.m.map((v, i) => (
                                  <td key={i} className={v < 0 ? "neg" : undefined}>
                                    {formatAcctCell(v, i)}
                                  </td>
                                ))}
                                <td className={rowTotal < 0 ? "neg" : undefined}>
                                  {formatAcctCell(rowTotal, null)}
                                </td>
                                <td style={{ color: "var(--mut)" }}>
                                  {kpis.revenue > 0 ? `${((Math.abs(rowTotal) / kpis.revenue) * 100).toFixed(1)}%` : "–"}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    );
                  }),
                  <tbody key={`${kind}-tot`}>
                    <tr className="v2td-tot-row">
                      <td className="l">{totalLabel}</td>
                      {monthly.map((v, i) => (
                        <td key={i} className={v < 0 ? "neg" : undefined}>
                          {formatAcctCell(v, i)}
                        </td>
                      ))}
                      <td className={secTotal < 0 ? "neg" : undefined}>{formatAcctCell(secTotal, null)}</td>
                      <td style={{ color: "var(--mut)" }}>
                        {kpis.revenue > 0 ? `${((Math.abs(secTotal) / kpis.revenue) * 100).toFixed(1)}%` : "–"}
                      </td>
                    </tr>
                  </tbody>,
                ];
              })}
            </table>
          </div>
        </div>
      )}

      {tab === "companies" && (
        <div className="card">
          <h3>
            P&amp;L by company ({pickedYear})
            <span className="note" style={{ fontWeight: 400, marginLeft: 8 }}>
              Click a company row to inspect its monthly P&amp;L
            </span>
          </h3>
          <DataTable
            columns={companyColumns}
            rows={companyComparison}
            rowKey={(c) => String(c.id)}
            searchText={(c) => c.name}
            defaultSortCol={3}
            defaultSortDir={-1}
            onRowClick={(c) => navigateTo(String(c.id), pickedYear, "statement")}
            isSelected={(c) => selectedCompanyId === c.id}
            footer={
              companyComparison.length > 1
                ? `Group total — Revenue: ${formatNumber(companyTotals.rev)} QAR · Cost: ${formatNumber(companyTotals.cost)} QAR · Net: ${formatNumber(companyTotals.net)} QAR (${companyTotals.margin !== null ? `${companyTotals.margin.toFixed(1)}%` : "–"})`
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
