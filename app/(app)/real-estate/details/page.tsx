import { requireUser } from "@/lib/guard";
import { SECTOR } from "@/lib/org";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { fmt, MONTHS, sum } from "@/lib/format";
import { link } from "@/lib/url";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { AL_MANZIL_NAME, dailyYears, keyFor, occupancy, report, revenueLines, years, loadReports } from "@/lib/reports";
import { listCompanies } from "@/lib/companies";
import { listTenancies } from "@/lib/tenancy";
import { CompareChart } from "@/components/charts";
import { CompanySelect } from "@/components/CompanySelect";
import { YearSelect } from "@/components/YearSelect";
import { HBars, Kpi, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Real Estate · One Transind" };
type Params = Promise<{ view?: string; company?: string; year?: string }>;

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<PageSkeleton kpis={0} hasFilters panels={1} />}><Content searchParams={searchParams} /></Suspense>;
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection(); // the P&L and stay-report files can change when a statement is uploaded
  await requireUser("real-estate");
  const translate = translator(await getLanguage());
  const [reports, { view, company, year }, allRealEstate] = await Promise.all([loadReports(), searchParams, listCompanies("", SECTOR.realEstate)]);
  const stay = view === "stay";
  const companies = allRealEstate.filter((c) => c.active && !c.hidden);
  const all = company === "all";
  const selected = all ? undefined : companies.find((c) => String(c.id) === company) ?? companies.find((c) => c.name.trim().toLowerCase() === AL_MANZIL_NAME) ?? companies[0];
  const companyParam = all ? "all" : selected && String(selected.id);
  const key = all ? companies.map(keyFor) : selected && keyFor(selected);
  const currentYear = currentCalendarPeriod().year;
  const dataYears = key ? (stay ? dailyYears(reports, key) : years(reports, key)) : [];
  const ys = dataYears.length ? [...new Set([...dataYears, currentYear])].sort((a, b) => a - b) : [];
  const pick = year && ys.includes(+year) ? +year : currentYear;
  const idx = ys.includes(pick) ? ys.indexOf(pick) : ys.length - 1;
  const toolbar = (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <div className="tabs">
        <Link href="/real-estate/overview" aria-pressed={false}>{translate("Overview")}</Link>
        <Link href="/real-estate/details" aria-pressed>{translate("Details")}</Link>
      </div>
      {!!companies.length && <CompanySelect companies={companies} value={all ? "all" : selected?.id} allLabel={translate("All")} base={link("/real-estate/details", { view: stay ? "stay" : undefined })} />}
      {!!ys.length && <YearSelect years={ys} value={ys[idx]} base={link("/real-estate/details", { view: stay ? "stay" : undefined, company: companyParam })} />}
      <div className="tabs">
        <Link href={link("/real-estate/details", { company: companyParam, year })} aria-pressed={!stay}>{translate("P&L")}</Link>
        <Link href={link("/real-estate/details", { view: "stay", company: companyParam, year })} aria-pressed={stay}>{translate("Stay report")}</Link>
      </div>
    </div>
  );
  if (!ys.length) return <>{toolbar}<p className="empty">No P&amp;L or stay-report data uploaded for {all ? "any company" : selected?.name ?? "this company"} yet.</p></>;
  const cur = ys[idx], prev = idx > 0 ? ys[idx - 1] : undefined;
  const R = ys.map((y) => report(reports, y, key!)), c = R[idx], p = idx > 0 ? R[idx - 1] : undefined;
  const O = ys.map((y) => occupancy(reports, y, key!)), oc = O[idx];
  const avg = (o: typeof oc) => ({ occ: sum(o.map((m) => m.sold)) / (sum(o.map((m) => m.avail)) || 1), adr: sum(o.map((m) => m.room)) / (sum(o.map((m) => m.sold)) || 1) });
  const revpar = (o: typeof oc) => sum(o.map((m) => m.room)) / (sum(o.map((m) => m.avail)) || 1);
  const rev = sum(c.revenue), cost = sum(c.totalCost), net = sum(c.net);
  // Cost and net need every company with a P&L that year to have costs: with none, "net" would just repeat revenue.
  const costedIn = (y: number) => {
    const activeKeys = [key!].flat().filter((k) => years(reports, k).includes(y));
    return activeKeys.length > 0 && activeKeys.every((k) => sum(report(reports, y, k).totalCost) !== 0);
  };
  const costed = costedIn(cur);
  const units = selected ? (await listTenancies().catch(() => [])).filter((r) => r.companyId === selected.id) : []; // the monthly occupancy workbook's roster; empty until it is uploaded
  // No costs for the chosen year yet (expenses not uploaded): show the latest earlier year that has them, labelled with its year.
  const costYear = costed ? cur : [...ys].reverse().find((y) => y < cur && costedIn(y));
  const cc = R[costYear ? ys.indexOf(costYear) : idx];
  const latestCosts = `${translate("Latest year with cost data")} (${cur} ${translate("not uploaded")})`;
  // One company: the stay report's room plus other revenue wins, the P&L only fills months it does not cover. "All": the P&L first, as the stay report cannot be added across companies that have no daily report.
  const monthRevenue = (j: number) => R[j].revenue.map((v, m) => { const stayMonth = O[j][m], withRoom = !all || R.some((x) => sum(x.roomRent) !== 0), daily = stayMonth.other + (withRoom ? stayMonth.room : 0); return all ? v || daily : daily || v; });
  const salesNow = monthRevenue(idx), salesBefore = idx > 0 ? monthRevenue(idx - 1) : undefined, sales = sum(salesNow);
  // Compare against the same months last year: the current year is usually only partly loaded.
  const upto = Math.max(1, ...salesNow.map((v, i) => (v ? i + 1 : 0)));
  const ytd = (a: number[]) => sum(a.slice(0, upto));
  const delta = (a: number, b?: number) => (b ? `${a >= b ? "+" : ""}${fmt(((a - b) / Math.abs(b)) * 100, 1)}% ${translate("vs")} ${upto < 12 ? `${MONTHS[0]}–${MONTHS[upto - 1]} ` : ""}${prev}` : undefined);
  return (
    <>
      {toolbar}
      {stay ? (
        <>
          <div className="kpis">
            <Kpi label={`${translate("Occupancy")} ${cur}`} value={`${fmt(avg(oc).occ * 100, 1)}%`} delta={prev ? `${fmt(avg(O[idx - 1]).occ * 100, 1)}% ${translate("in")} ${prev}` : undefined} />
            <Kpi label={`${translate("Average daily rate")} ${cur}`} value={fmt(avg(oc).adr, 0)} delta={prev ? `${fmt(avg(O[idx - 1]).adr, 0)} ${translate("in")} ${prev}` : undefined} />
            <Kpi label={`RevPAR ${cur}`} value={fmt(revpar(oc), 0)} delta={prev ? `${fmt(revpar(O[idx - 1]), 0)} ${translate("in")} ${prev}` : undefined} />
          </div>
          <div className="grid">
            <Panel span={12} title={translate("Occupancy and average daily rate by month")}>
              <div className="tw"><table>
                <thead><tr><th>{translate("Month")}</th>{[...ys].reverse().map((y) => <th key={y} className="n" colSpan={3}>{y}</th>)}</tr>
                  <tr><th />{[...ys].reverse().flatMap((y) => ["Occupancy", "ADR", "Long stay"].map((h) => <th key={y + h} className="n">{translate(h)}</th>))}</tr></thead>
                <tbody>{MONTHS.map((m, i) => (
                  <tr key={m}><td>{m}</td>{O.map((o, j) => [o, j] as const).reverse().flatMap(([o, j]) => [<td key={`${j}o`} className="n num">{o[i].days ? `${fmt(o[i].occ * 100, 1)}%` : "-"}</td>, <td key={`${j}a`} className="n num">{o[i].days ? fmt(o[i].adr) : "-"}</td>, <td key={`${j}l`} className="n num">{o[i].days ? `${fmt(o[i].longShare * 100, 1)}%` : "-"}</td>])}</tr>
                ))}</tbody>
              </table></div>
              <p className="note" style={{ marginTop: 8 }}>ADR = room revenue / rooms sold. RevPAR = room revenue / rooms available. Long stay = share of guests on long-stay rates. From Oct 2025 the report adds "other revenue" (space rental) on top of room revenue.</p>
            </Panel>
          </div>
        </>
      ) : (
        <>
          <div className="kpis">
            <Kpi label={`${translate("Revenue")} ${cur}`} value={`${fmt(sales / 1e6, 2)} M`} delta={delta(sales, salesBefore && ytd(salesBefore))} spark={salesNow.map((v) => v / 1e6)} up={!salesBefore || sales >= ytd(salesBefore)} />
            {costYear ? <>
              <Kpi label={`${translate("Total cost")} ${costYear}`} value={`${fmt(sum(cc.totalCost) / 1e6, 2)} M`} delta={costed ? delta(cost, p && ytd(p.totalCost)) : latestCosts} spark={cc.totalCost.map((v) => v / 1e6)} up={!costed || !p || cost <= ytd(p.totalCost)} />
              <Kpi label={`${translate("Net profit")} ${costYear}`} value={`${fmt(sum(cc.net) / 1e6, 2)} M`} delta={costed ? delta(net, p && ytd(p.net)) : latestCosts} spark={cc.net.map((v) => v / 1e6)} up={!costed || !p || net >= ytd(p.net)} />
              <Kpi label={`${translate("Net margin")} ${costYear}`} value={`${fmt(sum(cc.revenue) ? (sum(cc.net) / sum(cc.revenue)) * 100 : 0, 1)}%`} />
            </> : <Kpi label={translate("Cost, net profit and margin")} value="–" delta={translate("Not every company in view has cost data this year")} />}
          </div>
          <div className="grid">
            <Panel span={12} title={translate("Revenue by month")}>
              {/* Single company: the stay report's room plus other revenue, the P&L only for months before it starts. All: the P&L, then the stay report where the P&L has no month (room revenue only counts where a P&L books "Room Rent", as for Al Manzil). */}
              <CompareChart years={ys} series={ys.map((_, j) => monthRevenue(j).map((v) => v / 1e6 || null))} sel={upto - 1} />
            </Panel>
            {costed && <Panel span={12} title={translate("Net profit / loss by month")}>
              <CompareChart years={ys} series={R.map((r) => r.net.map((v, m) => (r.revenue[m] ? v / 1e6 : null)))} sel={upto - 1} />
            </Panel>}
            <Panel span={6} title={`${translate("Revenue by source")} - ${cur}`}>
              <HBars rows={revenueLines(reports, cur, key!).map(([l, v]) => ({ l, v: v / 1e6 }))} unit=" M" />
            </Panel>
            {costed && <Panel span={6} title={`${translate("Cost breakdown")} - ${cur}`}>
              <HBars rows={c.costGroups.map(([l, d]) => ({ l, v: sum(d) / 1e6 })).sort((a, b) => b.v - a.v)} unit=" M" />
            </Panel>}
            {!!units.length && <Panel span={12} title={`${translate("Units")} - ${selected!.name}`} src={`${units.filter((r) => r.tenant).length} / ${units.length} ${translate("Occupied")} · ${translate("Rent / month (QAR)")}: ${fmt(sum(units.map((r) => r.rent ?? 0)))}`}>
              <div className="tw"><table>
                <thead><tr><th>{translate("Unit")}</th><th>{translate("Tenant")}</th><th>{translate("Contract start")}</th><th>{translate("Contract end")}</th><th className="n">{translate("Rent / month (QAR)")}</th></tr></thead>
                <tbody>{units.map((r) => <tr key={r.line}><td>{r.unit}</td><td>{r.tenant ?? translate("Empty")}</td><td>{r.contractStart ?? "—"}</td><td>{r.contractEnd ?? "—"}</td><td className="n num">{r.rent ? fmt(r.rent) : "—"}</td></tr>)}</tbody>
              </table></div>
            </Panel>}
            {ys.map((y, i) => { const v = sum(R[i].revenue), salesOfYear = sum(monthRevenue(i)), tc = sum(R[i].totalCost), n = sum(R[i].net); return (
              <Panel key={y} span={ys.length <= 2 ? 6 : 4} title={`${translate("Year by year")} - ${y}`} src={`Full detail and upload: Admin › Company finance${selected ? ` (${selected.name})` : ""}`}>
                <div className="tw"><table>
                  <tbody>
                    <tr><td>{translate("Revenue")}</td><td className="n num">{fmt(salesOfYear)}</td></tr>
                    {costedIn(y) ? <>
                      <tr><td>{translate("Total cost")}</td><td className="n num">{fmt(tc)}</td></tr>
                      <tr><td>{translate("Net")}</td><td className="n num">{fmt(n)}</td></tr>
                      <tr><td>{translate("Margin")}</td><td className="n num">{fmt(v ? (n / v) * 100 : 0, 1)}%</td></tr>
                    </> : <tr><td>{translate("Cost and net")}</td><td className="n">–</td></tr>}
                  </tbody>
                </table></div>
              </Panel>
            ); })}
          </div>
        </>
      )}
    </>
  );
}
