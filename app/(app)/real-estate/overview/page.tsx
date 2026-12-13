import { requireUser } from "@/lib/guard";
import { SECTOR } from "@/lib/org";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { fmt, MONTHS, money, pct, sum } from "@/lib/format";
import { link } from "@/lib/url";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { keyFor, report, years, loadReports } from "@/lib/reports";
import { listCompanies } from "@/lib/companies";
import { listPropertyTypes } from "@/lib/property-types";
import { listTenancies, summarizeTenancy } from "@/lib/tenancy";
import { YearSelect } from "@/components/YearSelect";
import { CompareChart } from "@/components/charts";
import { HBars, Kpi, Panel } from "@/components/ui";
import { TenancyPanels } from "@/components/TenancyPanels";
import { PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Real Estate overview · One Transind" };

type Params = Promise<{ year?: string; tab?: string }>;
const TABS = [
  ["overview", "Overview"],
  ["tenancy", "Occupancy & leases"],
  ["pnl", "Property P&L"],
] as const;

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("real-estate");
  const translate = translator(await getLanguage());
  const [reports, params, companies, types, tenancies] = await Promise.all([
    loadReports(),
    searchParams,
    listCompanies("", SECTOR.realEstate),
    listPropertyTypes(),
    listTenancies().catch(() => []),
  ]);

  const withData = companies.filter((c) => c.active && !c.hidden && years(reports, keyFor(c)).length);
  const currentYear = currentCalendarPeriod().year;
  const dataYears = [...new Set(withData.flatMap((c) => years(reports, keyFor(c))))].sort((a, b) => a - b);
  const ys = dataYears.length ? [...new Set([...dataYears, currentYear])].sort((a, b) => a - b) : [];
  const tab = TABS.find(([k]) => k === params.tab)?.[0] ?? "overview";

  if (!ys.length) {
    return (
      <>
        <div className="bank-toolbar">
          <div className="bank-toolbar-left">
            <Link href="/real-estate/details" className="btn" style={{ textDecoration: "none" }}>
              {translate("Details →")}
            </Link>
          </div>
        </div>
        <p className="empty">{translate("No P&L data uploaded for any real-estate company yet.")}</p>
      </>
    );
  }

  const cur = params.year && ys.includes(+params.year) ? +params.year : currentYear;
  const names = new Map(types);
  const prevYear = cur - 1;
  const { month: currentMonth } = currentCalendarPeriod();

  const withSales = (c: { id: number }, y: number) => {
    const key = keyFor(c);
    const rep = report(reports, y, key);
    const sales = report(reports, y, key, reports.rows.get(`${key}|sales`) ?? []).revenue;
    const both = rep.revenue.map((v, i) => i).filter((i) => rep.revenue[i] && sales[i]);
    const pnlBoth = sum(both.map((i) => rep.revenue[i]));
    const salesBoth = sum(both.map((i) => sales[i]));
    const agrees = both.length > 0 && Math.abs(salesBoth - pnlBoth) <= 0.15 * Math.abs(pnlBoth);
    const revenue = rep.revenue.map((v, i) => {
      if (!agrees || v || !sales[i] || y > currentYear || (y === currentYear && i >= currentMonth)) return v;
      return sales[i];
    });
    return { ...rep, revenue, net: revenue.map((v, i) => v - rep.totalCost[i]) };
  };

  const per = withData
    .filter((c) => years(reports, keyFor(c)).includes(cur))
    .map((c) => ({ c, r: withSales(c, cur), p: withSales(c, prevYear) }))
    .map((x) => ({ ...x, costed: sum(x.r.totalCost) !== 0 }));

  const upto = Math.max(1, ...per.flatMap((x) => x.r.revenue.map((v, i) => (v ? i + 1 : 0))));
  const ytd = (a: number[]) => sum(a.slice(0, upto));
  const vsLabel = upto < 12 ? `${MONTHS[0]}–${MONTHS[upto - 1]} ${prevYear}` : String(prevYear);

  // Group by property type
  const groups = new Map<string, typeof per>();
  for (const x of per) groups.set(x.c.property_type, [...(groups.get(x.c.property_type) ?? []), x]);
  const allRows = [...groups]
    .map(([t, xs]) => {
      const cx = xs.filter((x) => x.costed);
      const rev = sum(xs.map((x) => sum(x.r.revenue)));
      const cRev = sum(cx.map((x) => sum(x.r.revenue)));
      const cst = sum(cx.map((x) => sum(x.r.totalCost)));
      const netVal = cRev - cst;
      const costGroups = new Map<string, number>();
      for (const x of cx) {
        for (const [l, d] of x.r.costGroups) costGroups.set(l, (costGroups.get(l) ?? 0) + sum(d));
      }
      return {
        name: names.get(t) ?? translate("Unassigned"),
        n: xs.length,
        costed: cx.length,
        overhead: rev === 0 && cst !== 0,
        revenue: rev,
        cost: cst,
        net: netVal,
        margin: cRev ? (netVal / cRev) * 100 : 0,
        costGroups: [...costGroups],
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const rows = allRows.filter((r) => !r.overhead);
  const costedPer = per.filter((x) => x.costed);
  const revenue = sum(rows.map((r) => r.revenue));
  const cost = sum(allRows.map((r) => r.cost));
  const cRevenue = sum(costedPer.map((x) => sum(x.r.revenue)));
  const net = cRevenue - cost;
  const marginPer = costedPer.filter((x) => sum(x.r.revenue) !== 0);
  const marginRevenue = sum(marginPer.map((x) => sum(x.r.revenue)));
  const margin = marginRevenue
    ? ((marginRevenue - sum(marginPer.map((x) => sum(x.r.totalCost)))) / marginRevenue) * 100
    : null;

  // Like-for-like YoY revenue growth
  const pairs = per.flatMap((x) =>
    x.r.revenue.slice(0, upto).flatMap((v, i) => (v && x.p.revenue[i] ? [{ cur: v, prev: x.p.revenue[i] }] : [])),
  );
  const likeCurrent = sum(pairs.map((m) => m.cur));
  const likePrevious = sum(pairs.map((m) => m.prev));
  const revYoY = likePrevious > 0 ? pct(likeCurrent, likePrevious) : null;
  const prevNet = sum(costedPer.map((x) => ytd(x.p.net)));
  const netYoY = prevNet ? pct(net, prevNet) : null;

  // Monthly revenue series for CompareChart (prevYear + cur)
  const monthlyPrev = MONTHS.map((_, i) => {
    const v = sum(per.map((x) => x.p.revenue[i] ?? 0));
    return v ? v / 1e6 : null;
  });
  const monthlyCur = MONTHS.map((_, i) => {
    const v = sum(per.map((x) => x.r.revenue[i] ?? 0));
    return v ? v / 1e6 : null;
  });
  const hasPrevSeries = monthlyPrev.some((v) => v !== null);
  const chartYears = hasPrevSeries ? [prevYear, cur] : [cur];
  const chartSeries = hasPrevSeries ? [monthlyPrev, monthlyCur] : [monthlyCur];

  // Cost structure totals
  const lineTotals = new Map<string, number>();
  for (const r of allRows.filter((x) => x.costed)) {
    for (const [l, v] of r.costGroups) {
      if (v > 0) lineTotals.set(l, (lineTotals.get(l) ?? 0) + v);
    }
  }
  const topCostLines = [...lineTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const totalCostPositive = sum(topCostLines.map(([, v]) => v));

  // Tenancy live KPIs + per-company occupancy lookup
  const today = new Date().toISOString().slice(0, 10);
  const hasTenancy = tenancies.length > 0;
  const occByCompanyId = new Map<number, { occPct: number; total: number; occupied: number; vacant: number }>();
  let totUnits = 0;
  let totOccupied = 0;
  let totVacant = 0;
  let ending90Count = 0;
  let ending90Rent = 0;
  let vacantRent = 0;

  if (hasTenancy) {
    for (const [companyId, tRows] of Map.groupBy(tenancies, (r) => r.companyId)) {
      const s = summarizeTenancy(tRows, today);
      totUnits += s.total;
      totOccupied += s.occupied;
      totVacant += s.vacant;
      const e90 = s.ending.filter((r) => r.daysLeft <= 90);
      ending90Count += e90.length;
      ending90Rent += sum(e90.map((r) => r.rent ?? 0));
      vacantRent += sum(s.vacantUnits.map((r) => r.rent ?? 0));
      occByCompanyId.set(companyId, {
        occPct: s.total > 0 ? (s.occupied / s.total) * 100 : 0,
        total: s.total,
        occupied: s.occupied,
        vacant: s.vacant,
      });
    }
  }
  const portfolioOccPct = totUnits > 0 ? (totOccupied / totUnits) * 100 : null;

  const byCompany = [...per]
    .sort((a, b) => sum(b.r.revenue) - sum(a.r.revenue))
    .filter((x) => sum(x.r.revenue) !== 0 || sum(x.r.totalCost) !== 0);

  const occChip = (val: number | undefined) => {
    if (val === undefined) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = val >= 94 ? "good" : val >= 85 ? "warn" : "bad";
    return <span className={`chip ${cls} plain num`}>{fmt(val, 1)}%</span>;
  };

  const marginChip = (val: number | null) => {
    if (val === null) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = val >= 40 ? "good" : val >= 15 ? "warn" : "bad";
    return <span className={`chip ${cls} plain num`}>{fmt(val, 1)}%</span>;
  };

  const base = "/real-estate/overview";
  const tabHref = (nextTab: string) => link(base, { year: String(cur), tab: nextTab });

  return (
    <>
      {/* Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <nav className="tabs" aria-label={translate("Real estate views")}>
            {TABS.map(([k, label]) => (
              <Link key={k} href={tabHref(k)} aria-pressed={tab === k} style={{ textDecoration: "none" }}>
                {translate(label)}
              </Link>
            ))}
          </nav>
        </div>

        <div className="bank-toolbar-right">
          <YearSelect years={ys} value={cur} base={link(base, { tab })} />
          <Link href="/real-estate/details" className="btn" style={{ textDecoration: "none" }}>
            {translate("Unit details →")}
          </Link>
        </div>
      </div>

      {/* 5-Card Real Estate Owner KPI Ribbon */}
      <div className="kpis">
        <Kpi
          label={`${translate("Portfolio revenue")} · ${cur}`}
          value={`${fmt(revenue / 1e6, 2)} M`}
          unit="QAR"
          delta={
            revYoY !== null
              ? `${revYoY >= 0 ? "▲" : "▼"} ${fmt(Math.abs(revYoY), 1)}% ${translate("vs")} ${vsLabel}`
              : `${per.length} ${translate("properties")}`
          }
          up={revYoY !== null ? revYoY >= 0 : undefined}
        />
        <Kpi
          label={`${translate("Net operating income")} · ${cur}`}
          value={costedPer.length ? `${fmt(net / 1e6, 2)} M` : "—"}
          unit={costedPer.length ? "QAR" : undefined}
          delta={
            margin !== null
              ? `${fmt(margin, 1)}% ${translate("NOI margin")}${netYoY !== null ? ` · ${netYoY >= 0 ? "▲" : "▼"} ${fmt(Math.abs(netYoY), 1)}%` : ""}`
              : undefined
          }
          up={costedPer.length ? net >= 0 : undefined}
        />
        {hasTenancy ? (
          <>
            <Kpi
              label={translate("Portfolio occupancy")}
              value={portfolioOccPct !== null ? `${fmt(portfolioOccPct, 1)}%` : "—"}
              delta={`${fmt(totOccupied)} / ${fmt(totUnits)} ${translate("units")} · ${fmt(totVacant)} ${translate("empty")}`}
              up={portfolioOccPct !== null ? portfolioOccPct >= 90 : undefined}
              href={tabHref("tenancy")}
            />
            <Kpi
              label={translate("Renewals next 90d")}
              value={ending90Rent > 0 ? money(ending90Rent) : fmt(ending90Count)}
              unit={ending90Rent > 0 ? "QAR/mo" : undefined}
              delta={`${fmt(ending90Count)} ${translate("contracts ending ≤90d")}`}
              href={tabHref("tenancy")}
            />
            <Kpi
              label={translate("Vacant rent leakage")}
              value={vacantRent > 0 ? money(vacantRent) : "0"}
              unit="QAR/mo"
              delta={`${fmt(totVacant)} ${translate("empty units")}`}
              up={totVacant === 0}
              href={tabHref("tenancy")}
            />
          </>
        ) : (
          <>
            <Kpi
              label={`${translate("Total cost")} · ${cur}`}
              value={costedPer.length ? `${fmt(cost / 1e6, 2)} M` : "—"}
              unit={costedPer.length ? "QAR" : undefined}
            />
            <Kpi
              label={translate("Net margin")}
              value={margin !== null ? `${fmt(margin, 1)}%` : "—"}
              up={margin !== null ? margin >= 25 : undefined}
            />
          </>
        )}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="grid">
          <Panel
            span={7}
            title={`${translate("Monthly portfolio revenue")} · ${chartYears.join(" / ")}`}
            src="QAR M"
          >
            <CompareChart years={chartYears} series={chartSeries} sel={upto - 1} />
          </Panel>

          <Panel
            span={5}
            title={translate("Revenue & margin by property type")}
            src={`${cur} · QAR`}
          >
            <div style={{ display: "grid", gap: 8 }}>
              {rows.map((r) => {
                const shareVal = revenue > 0 ? (r.revenue / revenue) * 100 : 0;
                return (
                  <div key={r.name} className="bank-util-row" style={{ padding: "2px 0" }}>
                    <div className="bank-util-head">
                      <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                        {r.name}{" "}
                        <span style={{ color: "var(--muted)", fontWeight: 400, fontSize: 11.5 }}>({r.n})</span>
                      </span>
                      <span className="num" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span>{money(r.revenue)}</span>
                        {r.costed > 0 && (
                          <span className="up" style={{ fontSize: 11.5 }}>
                            ({fmt(r.margin, 0)}% NOI)
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="bank-util-track">
                      <div className="bank-util-fill" style={{ width: `${Math.max(2, shareVal)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {margin !== null && (
              <div className="bank-contingent" style={{ fontSize: 12 }}>
                <span style={{ color: "var(--muted)" }}>{translate("Portfolio NOI margin")}</span>
                <strong className={`num ${margin >= 0 ? "up" : "down"}`}>
                  {fmt(margin, 1)}% ({money(net)} QAR)
                </strong>
              </div>
            )}
          </Panel>

          <Panel span={12} title={`${translate("Property performance scorecard")} · ${cur}`} src="QAR">
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Property")}</th>
                    <th>{translate("Type")}</th>
                    {hasTenancy && <th className="n">{translate("Occupancy")}</th>}
                    <th className="n">{translate("Revenue")}</th>
                    <th className="n">{translate("Operating cost")}</th>
                    <th className="n">{translate("Net (NOI)")}</th>
                    <th className="n">{translate("NOI margin")}</th>
                  </tr>
                </thead>
                <tbody>
                  {byCompany.map((x) => {
                    const rRev = sum(x.r.revenue);
                    const rCost = sum(x.r.totalCost);
                    const rNet = rRev - rCost;
                    const rMgn = x.costed && rRev > 0 ? (rNet / rRev) * 100 : null;
                    const occ = occByCompanyId.get(x.c.id);
                    return (
                      <tr key={x.c.id}>
                        <td style={{ fontWeight: 600, color: "var(--ink)" }}>{x.c.name}</td>
                        <td style={{ color: "var(--muted)" }}>{names.get(x.c.property_type) ?? "—"}</td>
                        {hasTenancy && <td className="n">{occChip(occ?.occPct)}</td>}
                        <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(rRev)}</td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{x.costed ? fmt(rCost) : "—"}</td>
                        <td className={`n num${x.costed ? (rNet < 0 ? " down" : " up") : ""}`} style={{ fontWeight: 600 }}>
                          {x.costed ? fmt(rNet) : "—"}
                        </td>
                        <td className="n">{marginChip(rMgn)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                {byCompany.length > 1 && (
                  <tfoot>
                    <tr>
                      <td colSpan={2}>{translate("Portfolio total")} ({byCompany.length})</td>
                      {hasTenancy && <td className="n">{occChip(portfolioOccPct ?? undefined)}</td>}
                      <td className="n num">{fmt(revenue)}</td>
                      <td className="n num">{costedPer.length ? fmt(cost) : "—"}</td>
                      <td className={`n num${costedPer.length ? (net < 0 ? " down" : " up") : ""}`}>
                        {costedPer.length ? fmt(net) : "—"}
                      </td>
                      <td className="n">{marginChip(margin)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 2: OCCUPANCY & LEASES */}
      {tab === "tenancy" && (
        <div className="grid">
          <Suspense fallback={<PanelSkeleton span={12} height={280} />}>
            <TenancyPanels />
          </Suspense>
        </div>
      )}

      {/* TAB 3: PROPERTY P&L */}
      {tab === "pnl" && (
        <div className="grid">
          <Panel
            span={5}
            title={translate("Operating cost structure")}
            src={`${cur} · QAR`}
          >
            {topCostLines.length > 0 ? (
              <HBars
                rows={topCostLines.map(([label, val]) => ({
                  l: label,
                  v: val,
                  after: totalCostPositive > 0 ? `${fmt((val / totalCostPositive) * 100, 1)}%` : undefined,
                }))}
                unit=" QAR"
              />
            ) : (
              <p className="empty">{translate("No cost breakdown available for")} {cur}.</p>
            )}
          </Panel>

          <Panel
            span={7}
            title={`${translate("YoY comparison by property")} · ${cur} ${translate("vs")} ${prevYear}`}
            src="QAR"
          >
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Property")}</th>
                    <th className="n">{cur} {translate("Rev")}</th>
                    <th className="n">{prevYear} {translate("Rev")}</th>
                    <th className="n">{translate("YoY")}</th>
                    <th className="n">{cur} {translate("NOI")}</th>
                  </tr>
                </thead>
                <tbody>
                  {byCompany.map((x) => {
                    const rCur = ytd(x.r.revenue);
                    const rPrev = ytd(x.p.revenue);
                    const rYoY = rPrev > 0 ? pct(rCur, rPrev) : null;
                    const rNet = sum(x.r.revenue) - sum(x.r.totalCost);
                    return (
                      <tr key={x.c.id}>
                        <td style={{ fontWeight: 600, color: "var(--ink)" }}>{x.c.name}</td>
                        <td className="n num" style={{ fontWeight: 600 }}>{fmt(rCur)}</td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{rPrev ? fmt(rPrev) : "—"}</td>
                        <td className={`n num${rYoY !== null ? (rYoY >= 0 ? " up" : " down") : ""}`}>
                          {rYoY === null ? "—" : `${rYoY >= 0 ? "▲" : "▼"} ${fmt(Math.abs(rYoY), 1)}%`}
                        </td>
                        <td className={`n num${x.costed ? (rNet < 0 ? " down" : " up") : ""}`} style={{ fontWeight: 600 }}>
                          {x.costed ? fmt(rNet) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
