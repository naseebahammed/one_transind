import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/guard";
import { MONTHS, pct, sum } from "@/lib/format";
import { roundMoney } from "@/lib/money";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { keyFor, loadReports, plRows, report, years, type ReportRow } from "@/lib/reports";
import { listCompanies } from "@/lib/companies";
import { SECTOR } from "@/lib/org";
import { V2Shell } from "../_components/V2Shell";
import { V2PnlDashboard, type PnlTabId } from "./_components/V2PnlDashboard";
import { V2PnlSkeleton } from "./_components/V2PnlSkeleton";

export const metadata = { title: "Monthly P&L · One Transind" };

type Params = Promise<{ company?: string; year?: string; tab?: string }>;
const VALID_TABS: readonly PnlTabId[] = ["statement", "accounts", "companies"];

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <V2Shell title="Trading & Distribution Dashboard" active="/v2/pnl">
      <Suspense fallback={<V2PnlSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </V2Shell>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("finance");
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
    return (
      <div className="card">
        <h3>Monthly P&amp;L</h3>
        <div className="note">No P&amp;L has been loaded for any company yet.</div>
      </div>
    );
  }

  const selected = companies.find((c) => String(c.id) === params.company);
  const currentYear = currentCalendarPeriod().year;
  const name = selected?.name ?? "All companies";
  const key = selected ? keyFor(selected) : companies.map(keyFor);
  const availableYears = years(reports, key);
  const ys = [...new Set([...availableYears, currentYear])].sort((a, b) => a - b);
  const picked = ys.includes(Number(params.year)) ? Number(params.year) : currentYear;
  const tab: PnlTabId = VALID_TABS.includes(params.tab as PnlTabId) ? (params.tab as PnlTabId) : "statement";
  const companyParam = selected ? String(selected.id) : "all";

  const rows = plRows(reports, picked, key);
  const summary = report(reports, picked, key);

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

  const costBridge = accountGroups
    .filter((g) => g.kind === "cost")
    .map((g) => ({
      name: g.main,
      val: Math.abs(sum(g.rows.flatMap((r) => r.m))),
    }))
    .filter((g) => g.val > 0)
    .sort((a, b) => b.val - a.val)
    .slice(0, 6);

  const activeIndices = MONTHS.map((_, i) => i).filter(
    (i) => summary.revenue[i] !== 0 || summary.totalCost[i] !== 0,
  );
  const peakIdx = activeIndices.length
    ? activeIndices.reduce((best, i) => (summary.net[i] > summary.net[best] ? i : best), activeIndices[0])
    : null;
  const lowIdx = activeIndices.length
    ? activeIndices.reduce((worst, i) => (summary.net[i] < summary.net[worst] ? i : worst), activeIndices[0])
    : null;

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

  return (
    <V2PnlDashboard
      key={`${companyParam}-${picked}-${tab}`}
      companies={companies.map((c) => ({ id: c.id, name: c.name }))}
      selectedCompanyId={selected?.id ?? null}
      companyName={name}
      years={ys}
      pickedYear={picked}
      priorYear={priorYear}
      initialTab={tab}
      lastActiveMonth={lastActiveMonth}
      summary={{
        revenue: summary.revenue,
        totalCost: summary.totalCost,
        net: summary.net,
      }}
      kpis={{
        revenue,
        costAbs,
        net,
        netMargin,
        revYoY,
        costYoY,
        netYoY,
        marginDiff,
        peakIdx,
        lowIdx,
      }}
      costBridge={costBridge}
      accountGroups={accountGroups}
      companyComparison={companyComparison}
      companyTotals={{
        rev: compTotRev,
        cost: compTotCost,
        net: compTotNet,
        margin: compTotMargin,
        delta: compTotDelta,
      }}
    />
  );
}
