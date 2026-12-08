import { requireUser } from "@/lib/guard";
import { SECTOR } from "@/lib/org";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { fmt, MONTHS, sum } from "@/lib/format";
import { link } from "@/lib/url";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { keyFor, report, years, loadReports } from "@/lib/reports";
import { listCompanies } from "@/lib/companies";
import { listPropertyTypes } from "@/lib/property-types";
import { YearSelect } from "@/components/YearSelect";
import { Panel } from "@/components/ui";
import { TenancyPanels } from "@/components/TenancyPanels";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Real Estate overview · One Transind" };
type Params = Promise<{ year?: string }>;

// One colour per cost group, cycled when there are more groups than colours.
const SEG = ["var(--brand)", "var(--cyan)", "var(--warn)", "var(--good)", "var(--accent)", "var(--series-2)"];
const pct = (v: number, max: number) => `${Math.min(100, Math.max(0, max ? (v / max) * 100 : 0))}%`;

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<PageSkeleton kpis={4} hasFilters panels={2} />}><Content searchParams={searchParams} /></Suspense>;
}

/** Change vs the previous year as a pill; `costLike` flips the colour so a rise reads as bad. */
function Change({ cur, prev, vs, costLike }: { cur: number; prev: number; vs: string; costLike?: boolean }) {
  if (!prev) return null;
  const c = ((cur - prev) / Math.abs(prev)) * 100;
  const good = costLike ? c <= 0 : c >= 0;
  return <span className={`dp num ${good ? "up" : "down"}`}>{c >= 0 ? "▲" : "▼"} {fmt(Math.abs(c), 1)}% {vs}</span>;
}

const Card = ({ label, value, neg, hl, children }: { label: string; value: string; neg?: boolean; hl?: boolean; children?: ReactNode }) => (
  <div className={`kpi${hl ? " hl" : ""}`}>
    <span className="l">{label}</span>
    <span className={`v num${neg ? " down" : ""}`}>{value}</span>
    {children}
  </div>
);

async function Content({ searchParams }: { searchParams: Params }) {
  await connection(); // the P&L files can change when a statement is uploaded
  await requireUser("real-estate");
  const translate = translator(await getLanguage());
  const [reports, { year }, companies, types] = await Promise.all([loadReports(), searchParams, listCompanies("", SECTOR.realEstate), listPropertyTypes()]);
  const withData = companies.filter((c) => c.active && !c.hidden && years(reports, keyFor(c)).length);
  const currentYear = currentCalendarPeriod().year;
  const dataYears = [...new Set(withData.flatMap((c) => years(reports, keyFor(c))))].sort((a, b) => a - b);
  const ys = dataYears.length ? [...new Set([...dataYears, currentYear])].sort((a, b) => a - b) : [];
  const tabs = (
    <nav className="tabs seg" aria-label="Real estate views">
      <Link href="/real-estate/overview" aria-pressed>{translate("Overview")}</Link>
      <Link href="/real-estate/details" aria-pressed={false}>{translate("Details")}</Link>
    </nav>
  );
  if (!ys.length) return <div className="reo"><div className="reo-bar">{tabs}</div><p className="empty">No P&amp;L data uploaded for any real-estate company yet.</p></div>;
  const cur = year && ys.includes(+year) ? +year : currentYear;
  const names = new Map(types);
  const prevYear = cur - 1;
  // Per company: a company missing this year's P&L, or uploading revenue only, must not skew totals, margins or the year-on-year change.
  // A month with no P&L revenue falls back to the company's daily sales report, so a late P&L upload doesn't show as a drop. Only finished months: the current month is part-loaded.
  const { month: currentMonth } = currentCalendarPeriod();
  const fromSales = new Set<number>();
  const withSales = (c: { id: number }, y: number) => {
    const key = keyFor(c), rep = report(reports, y, key), sales = report(reports, y, key, reports.rows.get(`${key}|sales`) ?? []).revenue;
    // Only trust the fallback when, in months that have both, the two sources agree within 15% (a company whose P&L books a different amount than its sales would show false jumps).
    const both = rep.revenue.map((v, i) => i).filter((i) => rep.revenue[i] && sales[i]);
    const pnlBoth = sum(both.map((i) => rep.revenue[i])), salesBoth = sum(both.map((i) => sales[i]));
    const agrees = both.length > 0 && Math.abs(salesBoth - pnlBoth) <= 0.15 * Math.abs(pnlBoth);
    const revenue = rep.revenue.map((v, i) => {
      if (!agrees || v || !sales[i] || y > currentYear || (y === currentYear && i >= currentMonth)) return v;
      if (y === cur) fromSales.add(i);
      return sales[i];
    });
    return { ...rep, revenue, net: revenue.map((v, i) => v - rep.totalCost[i]) };
  };
  const per = withData.filter((c) => years(reports, keyFor(c)).includes(cur)).map((c) => ({ c, r: withSales(c, cur), p: withSales(c, prevYear) }))
    .map((x) => ({ ...x, costed: sum(x.r.totalCost) !== 0 }));
  const missing = withData.filter((c) => !per.some((x) => x.c === c)).map((c) => c.name);
  const revenueOnly = per.filter((x) => !x.costed).map((x) => x.c.name);
  // Cost, net and margin need every property's costs: a partial total would read as the whole portfolio's result.
  const complete = !missing.length && !revenueOnly.length;
  // Compare against the same months last year: the current year is usually only partly loaded.
  const upto = Math.max(1, ...per.flatMap((x) => x.r.revenue.map((v, i) => (v ? i + 1 : 0))));
  const ytd = (a: number[]) => sum(a.slice(0, upto));
  const vsLabel = upto < 12 ? `${MONTHS[0]}–${MONTHS[upto - 1]} ${prevYear}` : String(prevYear);
  const groups = new Map<string, typeof per>();
  for (const x of per) groups.set(x.c.property_type, [...(groups.get(x.c.property_type) ?? []), x]);
  const allRows = [...groups].map(([t, xs]) => {
    const cx = xs.filter((x) => x.costed);
    const revenue = sum(xs.map((x) => sum(x.r.revenue))), cRevenue = sum(cx.map((x) => sum(x.r.revenue))), cost = sum(cx.map((x) => sum(x.r.totalCost))), net = cRevenue - cost;
    const costGroups = new Map<string, number>();
    for (const x of cx) for (const [l, d] of x.r.costGroups) costGroups.set(l, (costGroups.get(l) ?? 0) + sum(d));
    // shortcut: a type that has costs but no revenue at all counts as overhead; upgrade to an explicit flag on the property type if that guess ever misfires.
    return { name: names.get(t) ?? translate("Unassigned"), n: xs.length, costed: cx.length, complete: cx.length === xs.length, overhead: revenue === 0 && cost !== 0, revenue, cost, net, margin: cRevenue ? (net / cRevenue) * 100 : 0, costGroups: [...costGroups] };
  }).sort((a, b) => b.revenue - a.revenue);
  const rows = allRows.filter((r) => !r.overhead), overheadRows = allRows.filter((r) => r.overhead);
  const costedPer = per.filter((x) => x.costed);
  const revenue = sum(rows.map((r) => r.revenue)), cost = sum(allRows.map((r) => r.cost)), cRevenue = sum(costedPer.map((x) => sum(x.r.revenue))), net = cRevenue - cost;
  // Margin uses only properties that have both revenue and costs, so overhead and revenue-only properties don't distort it.
  const marginPer = costedPer.filter((x) => sum(x.r.revenue) !== 0);
  const marginRevenue = sum(marginPer.map((x) => sum(x.r.revenue)));
  const margin = marginRevenue ? ((marginRevenue - sum(marginPer.map((x) => sum(x.r.totalCost)))) / marginRevenue) * 100 : 0;
  const marginNote = `${translate("Margin of")} ${marginPer.length} ${translate("properties with revenue and costs")}`;
  // Shown on every figure that only covers the companies with costs.
  const coverage = complete ? null : `${costedPer.length} ${translate("of")} ${per.length} ${translate("companies with costs")}`;
  const monthly = MONTHS.map((_, i) => ({ cur: sum(per.map((x) => x.r.revenue[i] ?? 0)), prev: sum(per.map((x) => x.p.revenue[i] ?? 0)) }));
  const monthMax = Math.max(1, ...monthly.flatMap((m) => [m.cur, m.prev]));
  const byCompany = [...per].sort((a, b) => sum(b.r.revenue) - sum(a.r.revenue)).filter((x) => sum(x.r.revenue));
  // Growth compares only company-months that have revenue in both years: a month never loaded last year would count as pure growth.
  const pairs = per.flatMap((x) => x.r.revenue.slice(0, upto).flatMap((v, i) => (v && x.p.revenue[i] ? [{ cur: v, prev: x.p.revenue[i] }] : [])));
  const likeCurrent = sum(pairs.map((m) => m.cur)), likePrevious = sum(pairs.map((m) => m.prev));
  const prevCost = sum(costedPer.map((x) => ytd(x.p.totalCost))), prevNet = sum(costedPer.map((x) => ytd(x.p.net)));
  // Biggest cost groups get their own colour; the rest fold into "Other" so legend colours never repeat.
  const lineTotals = new Map<string, number>();
  const costRows = allRows.filter((r) => r.costed);
  for (const r of costRows) for (const [l, v] of r.costGroups) lineTotals.set(l, (lineTotals.get(l) ?? 0) + v);
  const top = [...lineTotals].sort((a, b) => b[1] - a[1]).map(([l]) => l).slice(0, lineTotals.size > SEG.length ? SEG.length - 1 : SEG.length);
  const costLines = lineTotals.size > top.length ? [...new Set([...top, "Other"])] : top;
  const lineOf = (l: string) => (top.includes(l) ? l : "Other");
  const barMax = Math.max(1, ...rows.flatMap((r) => [r.revenue, r.cost]));
  const lineShare = (l: string) => {
    const all = sum([...lineTotals.values()].map((v) => Math.max(0, v)));
    return all ? (sum([...lineTotals].filter(([k]) => lineOf(k) === l).map(([, v]) => Math.max(0, v))) / all) * 100 : 0;
  };
  const base = "/real-estate/overview";
  return (
    <div className="reo">
      <div className="reo-bar">
        {tabs}
        <YearSelect years={ys} value={cur} base={link(base, {})} />
      </div>
      <div className="kpis">
        <Card label={`${translate("Revenue")} ${cur}`} value={`${fmt(revenue / 1e6, 2)} M`} neg={revenue < 0}>
          <Change cur={likeCurrent} prev={likePrevious} vs={`${translate("vs")} ${vsLabel} (${translate("months with data in both years")})`} />
        </Card>
        <Card label={`${translate("Total cost")} ${cur}`} value={costedPer.length ? `${fmt(cost / 1e6, 2)} M` : "–"}>
          {coverage && costedPer.length > 0 && <small className="note">{coverage}</small>}
          {costedPer.length > 0 && <Change cur={cost} prev={prevCost} vs={`${translate("vs")} ${vsLabel}`} costLike />}
        </Card>
        <Card label={`${translate("Net profit")} ${cur}`} value={costedPer.length ? `${fmt(net / 1e6, 2)} M` : "–"} neg={net < 0} hl>
          {coverage && costedPer.length > 0 && <small className="note">{coverage}</small>}
          {costedPer.length > 0 && <Change cur={net} prev={prevNet} vs={`${translate("vs")} ${vsLabel}`} />}
        </Card>
        <div className="kpi ring">
          <svg viewBox="0 0 36 36" role="img" aria-label={marginPer.length ? `Net margin ${fmt(margin, 1)} percent` : "Net margin not available"}>
            <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--panel-2)" strokeWidth="4" />
            <circle cx="18" cy="18" r="15.9" fill="none" stroke={margin < 0 ? "var(--bad)" : "var(--good)"} strokeWidth="4" strokeLinecap="round"
              strokeDasharray={`${marginPer.length ? Math.min(100, Math.abs(margin)) : 0} 100`} pathLength={100} transform="rotate(-90 18 18)" />
          </svg>
          <div><span className="l">{translate("Net margin")}</span><span className={`v num${margin < 0 ? " down" : ""}`}>{marginPer.length ? `${fmt(margin, 1)}%` : "–"}</span>
            {marginPer.length > 0 && <small className="note">{marginNote}</small>}</div>
        </div>
      </div>
      {(missing.length > 0 || revenueOnly.length > 0) && (
        <p className="note">
          {missing.length > 0 && <>No {cur} P&amp;L uploaded, left out of every figure: {missing.join(", ")}. </>}
          {revenueOnly.length > 0 && <>Revenue only, no cost lines: {revenueOnly.join(", ")}. </>}
          Cost, net profit and margin cover only the companies that have costs. <Link href="/admin/imports">Upload the missing P&amp;L</Link>
        </p>
      )}
      <div className="grid">
        <Panel span={7} title={translate("Revenue vs cost by property type")}
          src={<span className="legend"><span><i className="sw rev" />{translate("Revenue")}</span><span><i className="sw cst" />{translate("Cost")}</span><span>· QAR M</span></span>}>
          <div className="pairs">{rows.map((r) => (
            <div className="pair" key={r.name}>
              <div className="nm"><span>{r.name}</span><small className="num">{fmt(r.revenue / 1e6, 2)} / {r.costed ? `${fmt(r.cost / 1e6, 2)}${r.complete ? "" : ` (${translate("partial")})`}` : translate("no cost data")}</small></div>
              <div className="t" title={`Revenue ${fmt(r.revenue)} QAR`}><b className="rev" style={{ width: pct(r.revenue, barMax) }} /></div>
              <div className="t" title={`Cost ${fmt(r.cost)} QAR`}><b className="cst" style={{ width: pct(r.cost, barMax), opacity: r.complete ? undefined : 0.55 }} /></div>
            </div>
          ))}</div>
        </Panel>
        <Panel span={5} title={translate("Where the cost goes")} src={translate("share of total")}>
          <div className="shares">{costRows.map((r) => {
            const total = sum(r.costGroups.map(([, v]) => Math.max(0, v)));
            const parts = costLines.map((l, i) => ({ l, c: SEG[i % SEG.length], v: Math.max(0, sum(r.costGroups.filter(([k]) => lineOf(k) === l).map(([, v]) => v))) })).filter((p) => p.v);
            const label = parts.map((p) => `${p.l} ${fmt((p.v / total) * 100, 0)}%`).join(", ");
            return (
              <div className="share" key={r.name}>
                <span>{r.name}<small className="note num"> {fmt(total / 1e6, 2)} M{r.complete ? "" : ` · ${translate("partial")}`}</small></span>
                <div className="stack" role="img" aria-label={`${r.name}: ${label || "no cost"}`}>
                  {parts.map((p) => <b key={p.l} title={`${p.l}: ${fmt(p.v)} QAR (${fmt((p.v / total) * 100, 1)}%)`} style={{ width: pct(p.v, total), background: p.c }} />)}
                </div>
              </div>
            );
          })}</div>
          {costRows.length > 0 && <div className="legend">{costLines.map((l, i) => <span key={l}><i className="sw" style={{ background: SEG[i % SEG.length] }} />{translate(l)} <span className="num">{fmt(lineShare(l), 0)}%</span></span>)}</div>}
        </Panel>
        <Panel span={12} title={translate("Comparison")} src={`QAR · ${cur}`}>
          <div className="tw"><table className="cmp">
            <thead><tr><th>{translate("Property type")}</th><th className="n">{translate("Companies")}</th><th className="n">{translate("Revenue")}</th><th className="n">{translate("Total cost")}</th><th className="n">{translate("Net")}</th><th className="n">{translate("Margin")}</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.name} className={i === 0 ? "hl" : undefined}>
                <td>{r.name}</td><td className="n num">{r.costed < r.n ? `${r.n} (${r.costed} ${translate("with costs")})` : r.n}</td><td className="n num">{fmt(r.revenue)}</td>
                {r.costed ? <>
                  <td className="n num">{fmt(r.cost)}</td>
                  <td className={`n num${r.net < 0 ? " down" : ""}`}>{fmt(r.net)}</td>
                  <td className="n"><span className={`mg num${r.margin < 0 ? " down" : ""}`}>{fmt(r.margin, 1)}% <i aria-hidden="true"><b style={{ width: pct(Math.abs(r.margin), 100) }} /></i></span></td>
                </> : <td className="n" colSpan={3}><small className="note">{translate("No cost data")}</small></td>}
              </tr>
            ))}
            {overheadRows.map((r) => (
              <tr key={r.name}>
                <td>{r.name} <small className="note">({translate("overhead")})</small></td><td className="n num">{r.n}</td><td className="n num">–</td>
                <td className="n num">{fmt(r.cost)}</td><td className="n num down">{fmt(-r.cost)}</td><td className="n num">n/a</td>
              </tr>
            ))}</tbody>
            <tfoot><tr>
              <td>{translate("Total")}</td><td className="n num">{per.length}</td><td className="n num">{fmt(revenue)}</td>
              {costedPer.length ? <>
                <td className="n num">{fmt(cost)}</td>
                <td className={`n num${net < 0 ? " down" : ""}`}>{fmt(net)}</td><td className={`n num${margin < 0 ? " down" : ""}`}>{fmt(margin, 1)}%</td>
              </> : <td className="n" colSpan={3}>{translate("No cost data")}</td>}
            </tr>{coverage && <tr><td colSpan={6}><small className="note">{translate("Cost and net cover")} {coverage}. {marginNote}.</small></td></tr>}</tfoot>
          </table></div>
        </Panel>
        <Panel span={7} title={translate("Revenue by company")} src={`QAR · ${cur} ${translate("vs")} ${vsLabel}`}>
          <div className="tw"><table className="cmp">
            <thead><tr><th>{translate("Company")}</th><th>{translate("Property type")}</th><th className="n">{translate("Revenue")}</th><th className="n">{translate("Change")}</th><th className="n">{translate("Margin")}</th></tr></thead>
            <tbody>{byCompany.map((x) => {
              const rev = sum(x.r.revenue), prev = ytd(x.p.revenue), m = ((rev - sum(x.r.totalCost)) / rev) * 100;
              return (
                <tr key={x.c.name}>
                  <td>{x.c.name}</td><td>{names.get(x.c.property_type) ?? translate("Unassigned")}</td><td className="n num">{fmt(rev)}</td>
                  <td className={`n num${prev && rev < prev ? " down" : ""}`}>{prev ? `${rev >= prev ? "▲" : "▼"} ${fmt(Math.abs(((rev - prev) / prev) * 100), 1)}%` : "–"}</td>
                  <td className={`n num${x.costed && m < 0 ? " down" : ""}`}>{x.costed ? `${fmt(m, 1)}%` : "–"}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </Panel>
        <Panel span={5} title={translate("Monthly revenue")} src={<span className="legend"><span><i className="sw" style={{ background: "var(--brand)" }} />{cur}</span><span><i className="sw" style={{ background: "var(--series-2)" }} />{prevYear}</span></span>}>
          <div role="img" aria-label={`Monthly revenue ${cur} against ${prevYear}`} style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 6, height: 180, alignItems: "end" }}>
            {monthly.map((m, i) => (
              <div key={MONTHS[i]} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}>
                <div style={{ display: "flex", alignItems: "flex-end", gap: 2, width: "100%", flex: 1 }}>
                  <b title={`${MONTHS[i]} ${cur}: ${fmt(m.cur)} QAR`} style={{ flex: 1, height: pct(m.cur, monthMax), background: "var(--brand)", borderRadius: 2 }} />
                  <b title={`${MONTHS[i]} ${prevYear}: ${fmt(m.prev)} QAR`} style={{ flex: 1, height: pct(m.prev, monthMax), background: "var(--series-2)", borderRadius: 2 }} />
                </div>
                <small className="note">{MONTHS[i]}{fromSales.has(i) ? "*" : ""}</small>
              </div>
            ))}
          </div>
          {fromSales.size > 0 && <p className="note">* {translate("Includes daily sales for companies whose P&L is not uploaded yet")}</p>}
        </Panel>
        <TenancyPanels />
      </div>
    </div>
  );
}
