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

type Params = Promise<{ year?: string; company?: string; tab?: string }>;
/** One sector's monthly sales page (Health & Beauty, Retail): sector = admin sector key, path = the page's route. */
type Props = { searchParams: Params; sector: string; path: string; title: string; kind?: "sales" | "pnl" };

const TABS = [
  ["overview", "Overview"],
  ["monthly", "Monthly breakdown"],
] as const;

export function SectorSales(p: Props) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} hasFilters panels={2} />}>
      <Content {...p} />
    </Suspense>
  );
}

const revenueOf = (reports: Reports, y: number, key: string | string[], kind: "sales" | "pnl") =>
  report(reports, y, key, plRows(reports, y, key, kind)).revenue;

async function Content({ searchParams, sector, path, title, kind = "sales" }: Props) {
  const sales = (reports: Reports, y: number, key: string | string[]) => revenueOf(reports, y, key, kind);
  const noun = kind === "pnl" ? "Revenue" : "Sales";
  await connection();
  await requireUser(path.split("/")[1]);
  const language = await getLanguage();
  const translate = translator(language);
  const [reports, { year, company, tab: rawTab }, allCompanies] = await Promise.all([
    loadReports(),
    searchParams,
    listCompanies("", sector),
  ]);

  const cos = allCompanies.filter((c) => c.active && !c.hidden && years(reports, keyFor(c), kind).length);
  const all = cos.map(keyFor);
  const dataYears = years(reports, all, kind);
  if (!dataYears.length) {
    return <p className="empty">No {noun.toLowerCase()} entered for any {title} company yet.</p>;
  }

  const currentYear = currentCalendarPeriod().year;
  const ys = [...new Set([...dataYears, currentYear])].sort((a, b) => a - b);
  const sel = cos.find((c) => String(c.id) === company);
  const keys = sel ? keyFor(sel) : all;
  const cur = year && ys.includes(+year) ? +year : currentYear;
  const tab = TABS.find(([k]) => k === rawTab)?.[0] ?? "overview";

  const grand = sales(reports, cur, all);
  const total = sel ? sales(reports, cur, keys) : grand;
  const finished = cur === currentYear ? Math.max(1, currentCalendarPeriod().month) : 12;
  const upto = Math.min(finished, Math.max(1, ...total.map((v, i) => (v ? i + 1 : 0))));
  const grandUpto = Math.min(finished, Math.max(1, ...grand.map((v, i) => (v ? i + 1 : 0))));
  const inProgress = cur === currentYear && total[finished] ? MONTHS[finished] : null;
  const period = upto < 12 ? `Jan–${MONTHS[upto - 1]}` : translate("full year");
  const ytd = (a: number[]) => sum(a.slice(0, upto));

  const ownYears = years(reports, keys, kind);
  const prev = ownYears.includes(cur - 1) ? sales(reports, cur - 1, keys) : null;
  const completedSlice = total.slice(0, upto);
  const best = completedSlice.reduce((b, v, i, a) => (v > a[b] ? i : b), 0);
  const shown = ownYears.filter((y) => y <= cur).slice(-3);

  const curYtd = ytd(total);
  const prevYtd = prev ? ytd(prev) : 0;
  const diff = prev ? curYtd - prevYtd : 0;

  // COGS & Net profit from P&L reports when present
  const cogsOf = (k: string | string[]) => plRows(reports, cur, k).filter((x) => x.main === "COGS");
  const companyCogsFor = (c: (typeof cos)[number], upToMonth: number) => {
    const cSales = sales(reports, cur, keyFor(c));
    const cCogs = cogsOf(keyFor(c));
    const ok = cCogs.length > 0 && cSales.slice(0, upToMonth).every((s, m) => !s || cCogs.some((x) => x.m[m] !== 0));
    return ok ? -sum(cCogs.map((x) => sum(x.m.slice(0, upToMonth)))) : null;
  };
  const companyNetFor = (c: (typeof cos)[number], upToMonth: number) => {
    const k = keyFor(c);
    if (!years(reports, k, "pnl").includes(cur)) return null;
    const pnl = report(reports, cur, k);
    const hasAny = pnl.revenue.slice(0, upToMonth).some(Boolean) || pnl.totalCost.slice(0, upToMonth).some(Boolean);
    return hasAny ? sum(pnl.net.slice(0, upToMonth)) : null;
  };

  const scopeCos = sel ? [sel] : cos;
  const hasCogs = scopeCos.every((c) => companyCogsFor(c, upto) !== null);
  const cogs = hasCogs ? -sum(cogsOf(keys).map((x) => ytd(x.m))) : null;

  const scopeNets = scopeCos.map((c) => companyNetFor(c, upto));
  const hasNet = scopeNets.length > 0 && scopeNets.every((v) => v !== null);
  const netProfit = hasNet ? sum(scopeNets as number[]) : null;
  const netMargin = netProfit !== null && curYtd > 0 ? (netProfit / curYtd) * 100 : null;

  const gaps = scopeCos
    .map((c) => {
      const slice = sales(reports, cur, keyFor(c)).slice(0, upto);
      // Only flag missing months when the company has at least one month of activity in the selected year (closed/inactive companies have 0 all year).
      const months = slice.some(Boolean) ? slice.flatMap((v, i) => (v ? [] : [MONTHS[i]])) : [];
      return { name: c.name, months };
    })
    .filter((g) => g.months.length);

  const filled = completedSlice.filter(Boolean).length || 1;
  const grandYtd = sum(grand.slice(0, grandUpto));

  const per = cos
    .map((c) => {
      const s = sum(sales(reports, cur, keyFor(c)).slice(0, grandUpto));
      const p = sum(sales(reports, cur - 1, keyFor(c)).slice(0, grandUpto));
      const cCogs = companyCogsFor(c, grandUpto);
      const gmPct = cCogs !== null && s > 0 ? ((s - cCogs) / s) * 100 : null;
      const cNet = companyNetFor(c, grandUpto);
      const curSlice = sales(reports, cur, keyFor(c)).slice(0, grandUpto);
      const missingMonths = curSlice.some(Boolean) ? curSlice.flatMap((v, i) => (v ? [] : [MONTHS[i]])) : [];
      return { c, s, p, gmPct, cNet, missingMonths };
    })
    .sort((a, b) => b.s - a.s);

  const perTotalPrev = sum(per.map((x) => x.p));
  const perTotalNet = per.every((x) => x.cNet !== null) ? sum(per.map((x) => x.cNet ?? 0)) : null;

  const tabHref = (nextTab: string) =>
    link(path, { year: String(cur), company: sel ? String(sel.id) : undefined, tab: nextTab });

  return (
    <>
      {/* Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <nav className="tabs" aria-label={translate("Sector views")}>
            {TABS.map(([k, label]) => (
              <Link key={k} href={tabHref(k)} aria-pressed={tab === k} style={{ textDecoration: "none" }}>
                {translate(label)}
              </Link>
            ))}
          </nav>
          <span className="chip plain">
            {sel?.name ?? translate(title)} · {cur} ({period})
          </span>
        </div>

        <div className="bank-toolbar-right">
          {cos.length > 1 && (
            <CompanySelect
              companies={cos}
              value={sel?.id ?? "all"}
              allLabel={translate("All companies")}
              label={translate("Company")}
              base={link(path, { year: String(cur), tab })}
            />
          )}
          <YearSelect
            years={ys}
            value={cur}
            base={link(path, { company: sel ? String(sel.id) : undefined, tab })}
          />
        </div>
      </div>

      {/* Missing-Month Gap Banner (only when an active company skipped a completed month) */}
      {gaps.length > 0 && (
        <div className="bank-alert warn" role="status">
          <div className="bank-alert-msg">
            <span className="chip warn plain">{translate("Data note")}</span>
            <span>
              {gaps.map((g) => (
                <span key={g.name}>
                  {translate("No data entered for")} <strong>{g.name}</strong>: {g.months.join(", ")}.{" "}
                </span>
              ))}
            </span>
          </div>
        </div>
      )}

      {/* Owner KPI Ribbon */}
      <div className="kpis">
        <Kpi
          label={`${translate(noun)} ${cur} (${period})`}
          value={money(curYtd)}
          unit="QAR"
          delta={
            prev ? (
              <>
                {diff >= 0 ? "+" : "-"}
                {money(Math.abs(diff))} <Change pct={pct(curYtd, prevYtd)} />
              </>
            ) : undefined
          }
          spark={completedSlice.map((v) => v / 1e6)}
          up={prev ? curYtd >= prevYtd : undefined}
        />
        {cogs !== null && (
          <Kpi
            label={`${translate("Gross profit")} (${period})`}
            value={money(curYtd - cogs)}
            unit="QAR"
            delta={`${fmt(curYtd ? ((curYtd - cogs) / curYtd) * 100 : 0, 1)}% ${translate("margin")} · ${translate("COGS")} ${money(cogs)}`}
            up={curYtd - cogs >= 0}
          />
        )}
        {netProfit !== null && (
          <Kpi
            label={`${translate("Net profit / loss")} (${period})`}
            value={money(netProfit)}
            unit="QAR"
            delta={netMargin !== null ? `${fmt(netMargin, 1)}% ${translate("net margin")}` : undefined}
            up={netProfit >= 0}
          />
        )}
        <Kpi
          label={translate("Monthly average")}
          value={money(curYtd / filled)}
          unit="QAR/mo"
          delta={`${filled} ${translate(filled > 1 ? "months" : "month")} ${translate("with sales")}`}
        />
        <Kpi
          label={translate("Peak month")}
          value={total[best] ? `${MONTHS[best]} ${cur}` : "—"}
          delta={total[best] ? `${money(total[best])} QAR` : undefined}
        />
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="grid">
          <Panel
            span={cos.length > 1 ? 7 : 12}
            title={`${translate(`${noun} by month`)} · ${shown.join(" / ")}`}
            src="QAR M"
          >
            <CompareChart
              years={shown}
              series={shown.map((y) => sales(reports, y, keys).map((v) => v / 1e6 || null))}
              sel={upto - 1}
            />
          </Panel>

          {cos.length > 1 && (
            <Panel
              span={5}
              title={translate("Sales share by company")}
              src={`${period} ${cur}`}
            >
              <div style={{ display: "grid", gap: 6 }}>
                {per.map((x) => {
                  const shareVal = grandYtd > 0 ? (x.s / grandYtd) * 100 : 0;
                  const active = sel?.id === x.c.id;
                  const yoy = x.p > 0 ? pct(x.s, x.p) : null;
                  return (
                    <Link
                      key={x.c.id}
                      href={link(path, { year: String(cur), company: active ? undefined : String(x.c.id), tab })}
                      className="bank-util-row"
                      style={active ? { background: "var(--brand-soft)" } : undefined}
                    >
                      <div className="bank-util-head">
                        <span style={{ fontWeight: 600, color: "var(--ink)" }}>{x.c.name}</span>
                        <span className="num" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span>{money(x.s)}</span>
                          {yoy !== null && (
                            <span className={yoy >= 0 ? "up" : "down"} style={{ fontSize: 11.5 }}>
                              ({yoy >= 0 ? "+" : ""}{fmt(yoy, 1)}%)
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="bank-util-track">
                        <div className="bank-util-fill" style={{ width: `${Math.max(2, shareVal)}%` }} />
                      </div>
                    </Link>
                  );
                })}
              </div>

              {per[0] && grandYtd > 0 && (
                <div className="bank-contingent" style={{ fontSize: 12 }}>
                  <div>
                    <span style={{ color: "var(--muted)" }}>{translate("Largest")}: </span>
                    <strong style={{ color: "var(--ink)" }}>{per[0].c.name}</strong>
                  </div>
                  <div className="num" style={{ fontWeight: 700, color: "var(--cyan)" }}>
                    {fmt((per[0].s / grandYtd) * 100, 1)}% {translate("share")}
                  </div>
                </div>
              )}
            </Panel>
          )}

          {/* Company Performance Scorecard */}
          <Panel
            span={12}
            title={`${translate("Companies")} · ${period} ${cur}`}
            src={
              sel ? (
                <Link href={link(path, { year: String(cur), tab })} className="bank-alert-link">
                  {translate("Show all companies")}
                </Link>
              ) : (
                "QAR"
              )
            }
          >
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Company")}</th>
                    <th className="n">{cur} ({period})</th>
                    <th className="n">{cur - 1} {translate("same period")}</th>
                    <th className="n">{translate("Change")}</th>
                    <th className="n">{translate("Gross margin")}</th>
                    <th className="n">{translate("Net profit / loss")}</th>
                    <th className="n">{translate("Share of sales")}</th>
                  </tr>
                </thead>
                <tbody>
                  {per.map((x) => {
                    const shareVal = grandYtd > 0 ? (x.s / grandYtd) * 100 : 0;
                    const active = sel?.id === x.c.id;
                    return (
                      <tr key={x.c.id} className={active ? "fin-row-active" : undefined}>
                        <td>
                          <Link
                            href={link(path, { year: String(cur), company: active ? undefined : String(x.c.id), tab })}
                            className="bank-row-link"
                          >
                            <span>{x.c.name}</span>
                            {x.missingMonths.length > 0 && (
                              <span className="chip warn plain" style={{ fontSize: 10.5 }}>
                                {x.missingMonths.join(", ")} {translate("missing")}
                              </span>
                            )}
                          </Link>
                        </td>
                        <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(x.s)}</td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{x.p ? fmt(x.p) : "—"}</td>
                        <td className="n">{x.p ? <Change pct={pct(x.s, x.p)} /> : "—"}</td>
                        <td className="n num">
                          {x.gmPct !== null ? (
                            <span className={`chip ${x.gmPct >= 30 ? "good" : x.gmPct >= 15 ? "warn" : "bad"} plain num`}>
                              {fmt(x.gmPct, 1)}%
                            </span>
                          ) : (
                            <span style={{ color: "var(--muted)" }}>—</span>
                          )}
                        </td>
                        <td className={`n num${x.cNet !== null ? (x.cNet < 0 ? " down" : " up") : ""}`}>
                          {x.cNet !== null ? money(x.cNet) : "—"}
                        </td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{fmt(shareVal, 1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
                {per.length > 1 && (
                  <tfoot>
                    <tr>
                      <td>{translate("Total")} ({per.length})</td>
                      <td className="n num">{fmt(grandYtd)}</td>
                      <td className="n num">{perTotalPrev ? fmt(perTotalPrev) : "—"}</td>
                      <td className="n">{perTotalPrev ? <Change pct={pct(grandYtd, perTotalPrev)} /> : "—"}</td>
                      <td className="n" />
                      <td className={`n num${perTotalNet !== null ? (perTotalNet < 0 ? " down" : " up") : ""}`}>
                        {perTotalNet !== null ? money(perTotalNet) : "—"}
                      </td>
                      <td className="n num">100.0%</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 2: MONTHLY BREAKDOWN */}
      {tab === "monthly" && (
        <Panel
          title={`${translate("Monthly figures")} · ${cur} ${translate("vs")} ${cur - 1}`}
          src={`${sel?.name ?? translate(title)} · QAR`}
        >
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>{translate("Month")}</th>
                  <th className="n">{cur}</th>
                  <th className="n">{cur - 1}</th>
                  <th className="n">{translate("Difference")}</th>
                  <th className="n">{translate("Change")}</th>
                  <th className="n">{translate("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {MONTHS.map((m, i) => {
                  const a = total[i];
                  const b = prev?.[i] ?? 0;
                  const isInProg = Boolean(inProgress && i === finished);
                  const isPeak = i === best && a > 0 && i < upto;
                  return (
                    <tr key={m}>
                      <td style={{ fontWeight: 600, color: "var(--ink)" }}>{m}</td>
                      <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{a ? fmt(a) : "—"}</td>
                      <td className="n num" style={{ color: "var(--muted)" }}>{b ? fmt(b) : "—"}</td>
                      <td className={`n num${a && b && !isInProg ? (a >= b ? " up" : " down") : ""}`}>
                        {a && b && !isInProg ? `${a >= b ? "+" : "-"}${fmt(Math.abs(a - b))}` : "—"}
                      </td>
                      <td className="n">{a && b && !isInProg ? <Change pct={pct(a, b)} /> : "—"}</td>
                      <td className="n">
                        {isInProg ? (
                          <span className="chip warn plain">{translate("In progress")}</span>
                        ) : isPeak ? (
                          <span className="chip good plain">{translate("Peak month")}</span>
                        ) : (
                          <span style={{ color: "var(--muted)" }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>{translate("Total")} ({period})</td>
                  <td className="n num">{fmt(curYtd)}</td>
                  <td className="n num">{prev ? fmt(prevYtd) : "—"}</td>
                  <td className={`n num${prev ? (diff >= 0 ? " up" : " down") : ""}`}>
                    {prev ? `${diff >= 0 ? "+" : "-"}${fmt(Math.abs(diff))}` : "—"}
                  </td>
                  <td className="n">{prev ? <Change pct={pct(curYtd, prevYtd)} /> : "—"}</td>
                  <td className="n" />
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
