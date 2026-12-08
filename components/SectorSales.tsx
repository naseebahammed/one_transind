import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { keyFor, plRows, report, years, loadReports, type Reports } from "@/lib/reports";
import { listCompanies } from "@/lib/companies";
import { fmt, money, MONTHS, pct, sum } from "@/lib/format";
import { link } from "@/lib/url";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { CompareChart } from "@/components/charts";
import { CompanySelect } from "@/components/CompanySelect";
import { YearSelect } from "@/components/YearSelect";
import { Change, Kpi, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

type Params = Promise<{ year?: string; company?: string }>;
/** One sector's monthly sales page (Health & Beauty, Retail): sector = admin sector key, path = the page's route. */
type Props = { searchParams: Params; sector: string; path: string; title: string; kind?: "sales" | "pnl" }; // kind "pnl": the sector has no sales grid, so revenue comes from the P&L

export function SectorSales(p: Props) {
  return <Suspense fallback={<PageSkeleton kpis={4} hasFilters panels={2} />}><Content {...p} /></Suspense>;
}

// Monthly sales per company, entered under Admin → Finance (sales grid).
const revenueOf = (reports: Reports, y: number, key: string | string[], kind: "sales" | "pnl") => report(reports, y, key, plRows(reports, y, key, kind)).revenue;

async function Content({ searchParams, sector, path, title, kind = "sales" }: Props) {
  const sales = (reports: Reports, y: number, key: string | string[]) => revenueOf(reports, y, key, kind);
  const noun = kind === "pnl" ? "Revenue" : "Sales";
  await connection(); // sales files change when figures are edited in admin
  await requireUser(path.split("/")[1]);
  const language = await getLanguage(), translate = translator(language);
  const [reports, { year, company }, allCompanies] = await Promise.all([loadReports(), searchParams, listCompanies("", sector)]);
  const cos = allCompanies.filter((c) => c.active && !c.hidden && years(reports, keyFor(c), kind).length);
  const all = cos.map(keyFor);
  const dataYears = years(reports, all, kind);
  if (!dataYears.length) return <p className="empty">No {noun.toLowerCase()} entered for any {title} company yet.</p>;
  const currentYear = currentCalendarPeriod().year;
  const ys = [...new Set([...dataYears, currentYear])].sort((a, b) => a - b);
  const sel = cos.find((c) => String(c.id) === company); // undefined = all companies
  const keys = sel ? keyFor(sel) : all;
  const cur = year && ys.includes(+year) ? +year : currentYear;
  const grand = sales(reports, cur, all);
  const total = sel ? sales(reports, cur, keys) : grand;
  // Compare against the same months last year: the current year is usually only partly loaded.
  // The current month is only part-loaded (daily receipts count as a whole month), so it stays out of the comparison period.
  const finished = cur === currentYear ? Math.max(1, currentCalendarPeriod().month) : 12;
  const upto = Math.min(finished, Math.max(1, ...total.map((v, i) => (v ? i + 1 : 0))));
  const grandUpto = Math.min(finished, Math.max(1, ...grand.map((v, i) => (v ? i + 1 : 0))));
  const inProgress = cur === currentYear && total[finished] ? MONTHS[finished] : null;
  const period = upto < 12 ? `Jan–${MONTHS[upto - 1]}` : translate("full year");
  const ytd = (a: number[]) => sum(a.slice(0, upto));
  const ownYears = years(reports, keys, kind);
  const prev = ownYears.includes(cur - 1) ? sales(reports, cur - 1, keys) : null;
  const best = total.indexOf(Math.max(...total));
  const shown = ownYears.filter((y) => y <= cur).slice(-3);
  const per = cos.map((c) => ({ c, s: sum(sales(reports, cur, keyFor(c)).slice(0, grandUpto)), p: sum(sales(reports, cur - 1, keyFor(c)).slice(0, grandUpto)) })).sort((a, b) => b.s - a.s);
  const grandYtd = sum(grand.slice(0, grandUpto));
  const diff = prev ? ytd(total) - ytd(prev) : 0;
  // Gross profit only when every company in view has COGS in its P&L for every month with sales up to upto.
  const cogsOf = (k: string | string[]) => plRows(reports, cur, k).filter((x) => x.main === "COGS");
  const hasCogs = (sel ? [sel] : cos).every((c) => {
    const cSales = sales(reports, cur, keyFor(c)), cCogs = cogsOf(keyFor(c));
    return cCogs.length > 0 && cSales.slice(0, upto).every((s, m) => !s || cCogs.some((x) => x.m[m] !== 0));
  });
  const cogs = hasCogs ? -sum(cogsOf(keys).map((x) => ytd(x.m))) : null; // costs are stored negative
  const cogsPartial = cogs === null && (sel ? [sel] : cos).some((c) => cogsOf(keyFor(c)).length > 0); // no explanation when a sector never enters COGS at all
  const gaps = (sel ? [sel] : cos).map((c) => ({ name: c.name, months: sales(reports, cur, keyFor(c)).slice(0, upto).flatMap((v, i) => (v ? [] : [MONTHS[i]])) })).filter((g) => g.months.length);
  const filled = total.slice(0, upto).filter(Boolean).length || 1; // months with sales entered, not empty gaps

  return (
    <>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <h2 style={{ marginInlineEnd: "auto" }}>{language === "ar" ? `${translate(noun.toLowerCase())} ${sel?.name ?? translate(title)}` : `${sel?.name ?? title} ${noun.toLowerCase()}`} · {cur}</h2>
        {cos.length > 1 && <CompanySelect companies={cos} value={sel?.id ?? "all"} allLabel={translate("All companies")} base={link(path, { year })} />}
        <YearSelect years={ys} value={cur} base={link(path, { company: sel && String(sel.id) })} />
      </div>
      {(gaps.length > 0 || inProgress || cogsPartial) && (
        <p className="note">
          {gaps.map((g) => <span key={g.name}>{translate("No data entered for")} {g.name}: {g.months.join(", ")}. </span>)}
          {inProgress && <span>{inProgress} {translate("is still in progress and left out of the comparison")}. </span>}
          {cogsPartial && <span>{translate("Gross profit is hidden: cost of goods sold is not entered for every month with sales")}.</span>}
        </p>
      )}
      <div className="kpis">
        <Kpi label={`${translate(noun)} ${cur} (${period})`} value={money(ytd(total))} delta={prev ? <>{diff >= 0 ? "+" : "-"}{money(Math.abs(diff))} <Change pct={pct(ytd(total), ytd(prev))} /></> : undefined} spark={total.slice(0, upto).map((v) => v / 1e6)} up={!prev || ytd(total) >= ytd(prev)} />
        <Kpi label={`${translate("Same period")} ${cur - 1}`} value={prev ? money(ytd(prev)) : "—"} />
        <Kpi label={translate("Monthly average")} value={money(ytd(total) / filled)} delta={`${filled} ${translate(filled > 1 ? "months" : "month")} ${translate("with sales")}`} />
        <Kpi label={translate("Best month")} value={total[best] ? MONTHS[best] : "—"} delta={total[best] ? money(total[best]) : undefined} />
        {cogs !== null && <Kpi label={`${translate("Gross profit")} (${period})`} value={money(ytd(total) - cogs)} delta={`${fmt(ytd(total) ? ((ytd(total) - cogs) / ytd(total)) * 100 : 0, 1)}% ${translate("margin")} · ${translate("COGS")} ${money(cogs)}`} />}
      </div>
      <div className="grid">
        <Panel span={12} title={translate(`${noun} by month`)}>
          <CompareChart years={shown} series={shown.map((y) => sales(reports, y, keys).map((v) => v / 1e6 || null))} sel={upto - 1} />
        </Panel>
        <Panel span={6} title={`${translate("Monthly figures")} ${cur} ${translate("vs")} ${cur - 1}`}>
          <div className="tw compact"><table>
            <thead><tr><th>{translate("Month")}</th><th className="n">{cur}</th><th className="n">{cur - 1}</th><th className="n">{translate("Difference")}</th><th className="n">{translate("Change")}</th></tr></thead>
            <tbody>{MONTHS.map((m, i) => {
              const a = total[i], b = prev?.[i] ?? 0;
              return (
                <tr key={m}>
                  <td>{m}</td>
                  <td className="n num">{a ? fmt(a) : "—"}</td>
                  <td className="n num">{b ? fmt(b) : "—"}</td>
                  <td className="n num">{a && b ? `${a >= b ? "+" : "-"}${fmt(Math.abs(a - b))}` : "—"}</td>
                  <td className="n">{a && b ? <Change pct={pct(a, b)} /> : "—"}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </Panel>
        <Panel span={6} title={`${translate("Companies")} (${period} ${cur})`}>
          <div className="tw compact"><table>
            <thead><tr><th>{translate("Company")}</th><th className="n">{cur}</th><th className="n">{cur - 1} {translate("same period")}</th><th className="n">{translate("Change")}</th><th style={{ width: "30%" }}>{translate("Share of sales")}</th></tr></thead>
            <tbody>{per.map((x) => {
              const share = grandYtd ? (x.s / grandYtd) * 100 : 0;
              return (
                <tr key={x.c.id}>
                  <td><Link href={link(path, { year, company: sel?.id === x.c.id ? undefined : String(x.c.id) })} style={{ fontWeight: sel?.id === x.c.id ? 700 : undefined }}>{x.c.name}</Link></td>
                  <td className="n num">{fmt(x.s)}</td>
                  <td className="n num">{x.p ? fmt(x.p) : "—"}</td>
                  <td className="n">{x.p ? <Change pct={pct(x.s, x.p)} /> : "—"}</td>
                  <td><div className="hbar" style={{ gridTemplateColumns: "1fr 48px" }}><span className="track"><span className="fill" style={{ display: "block", width: `${Math.max(1, share)}%` }} /></span><span className="num">{fmt(share, 1)}%</span></div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </Panel>
      </div>
    </>
  );
}
