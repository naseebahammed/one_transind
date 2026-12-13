import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { fmt, MONTHS, sum } from "@/lib/format";
import { listCompanies } from "@/lib/companies";
import { listEmployees } from "@/lib/employee-records";
import { headcountByCompany, latestHeadcount } from "@/lib/headcount";
import { departmentMovements, monthlyMovements } from "@/lib/employees";
import { link, parsePath } from "@/lib/url";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { YearSelect } from "@/components/YearSelect";
import { HrMovementsChart } from "@/components/hr-movements-chart";
import { HrMovementsTable } from "@/components/hr-movements-table";
import { Empty, Kpi, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Human resources · One Transind" };

type Params = Promise<{ h?: string; tab?: string; year?: string }>;
const TABS = [
  ["overview", "Overview"],
  ["directory", "Directory"],
  ["movements", "Staff movements"],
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
  await requireUser("hr");
  const [language, { h, tab: rawTab, year: rawYear }, staff, registry] = await Promise.all([
    getLanguage(),
    searchParams,
    listEmployees(),
    listCompanies(),
  ]);
  const translate = translator(language);
  const p = parsePath(h);
  const currentYear = new Date().getFullYear();

  // Derive available years from staff join/leave dates
  const yearSet = new Set<number>([currentYear]);
  for (const e of staff) {
    const jy = Number(e.joined?.slice(0, 4));
    if (jy >= 2020 && jy <= currentYear) yearSet.add(jy);
    const ly = Number(e.left?.slice(0, 4));
    if (ly >= 2020 && ly <= currentYear) yearSet.add(ly);
  }
  const years = [...yearSet].sort((a, b) => a - b);
  const year = years.includes(Number(rawYear)) ? Number(rawYear) : currentYear;

  // If ?h= is present without an explicit tab, land on Directory so bookmarked links keep working
  const defaultTab = p.length > 0 ? "directory" : "overview";
  const tab = TABS.find(([k]) => k === rawTab)?.[0] ?? defaultTab;

  const headcount = latestHeadcount();
  const moves = monthlyMovements(staff, year);
  const byCompanyMoves = departmentMovements(
    staff.map((e) => ({ ...e, department: e.company })),
    year,
  );
  const byCompanyMap = new Map(byCompanyMoves.map((d) => [d.department, d]));

  const totalJoined = sum(moves.joiners);
  const totalLeft = sum(moves.leavers);
  const netDelta = totalJoined - totalLeft;
  const activeTotal = headcount?.total ?? 0;
  const turnoverPct = activeTotal > 0 ? (totalLeft / activeTotal) * 100 : null;
  const retentionPct = turnoverPct !== null ? Math.max(0, 100 - turnoverPct) : null;
  const elapsedMonths = year === currentYear ? Math.max(1, new Date().getMonth() + 1) : 12;

  // Directory headcount & drill-down
  const byHeadcount = headcountByCompany();
  const companies = [
    ...registry.filter((c) => !c.hidden).map((c) => c.name),
    ...(byHeadcount.companies.has("Unassigned") ? ["Unassigned"] : []),
  ]
    .map((name): [string, number] => [name, byHeadcount.companies.get(name) ?? 0])
    .sort((x, y) =>
      x[0] === "Unassigned" ? 1 : y[0] === "Unassigned" ? -1 : y[1] - x[1] || x[0].localeCompare(y[0]),
    );

  const company = companies.some(([name]) => name === p[0]) ? p[0] : undefined;
  const units = company ? byHeadcount.departments(company) : [];
  const unit = units.some(([name]) => name === p[1]) ? p[1] : undefined;
  const people = unit
    ? staff
        .filter((e) => !e.left && e.department.trim().toUpperCase() === unit)
        .sort((x, y) => y.joined.localeCompare(x.joined))
    : [];
  const unitCount = units.find(([name]) => name === unit)?.[1] ?? 0;
  const list = company ? units : companies;
  const biggest = Math.max(1, ...list.map((r) => r[1]));
  const crumbs = [company, unit].filter((x): x is string => !!x);

  // Nationality breakdown from active staff records
  const natCounts = new Map<string, number>();
  const activeStaff = staff.filter((e) => !e.left);
  for (const e of activeStaff) {
    const n = (e.nationality || "").trim() || translate("Unknown");
    natCounts.set(n, (natCounts.get(n) ?? 0) + 1);
  }
  const natSorted = [...natCounts.entries()].sort((a, b) => b[1] - a[1]);
  const topNats = natSorted.slice(0, 6);
  const otherNatsCount = sum(natSorted.slice(6).map(([, c]) => c));
  const natRows = otherNatsCount > 0 ? [...topNats, [translate("Other"), otherNatsCount] as [string, number]] : topNats;
  const natTotal = activeStaff.length;

  // Combined company hiring & turnover table
  const companyNamesForTable = new Set<string>([
    ...companies.filter(([, count]) => count > 0).map(([name]) => name),
    ...byCompanyMoves.map((d) => d.department),
  ]);
  const companyScorecard = [...companyNamesForTable]
    .map((name) => {
      const active = byHeadcount.companies.get(name) ?? 0;
      const m = byCompanyMap.get(name);
      const joiners = m?.joiners ?? 0;
      const leavers = m?.leavers ?? 0;
      const net = joiners - leavers;
      const turn = active > 0 ? (leavers / active) * 100 : null;
      return { name, active, joiners, leavers, net, turn };
    })
    .filter((r) => r.active > 0 || r.joiners > 0 || r.leavers > 0)
    .sort((a, b) => b.active - a.active || b.joiners + b.leavers - (a.joiners + a.leavers));

  // Staff movements sorted newest movement first
  const staffMovements = [...staff]
    .sort((a, b) => (b.left ?? b.joined ?? "").localeCompare(a.left ?? a.joined ?? ""))
    .map((e) => ({
      id: e.id,
      name: e.name,
      company: e.company,
      department: e.department,
      designation: e.designation,
      nationality: e.nationality,
      joined: e.joined,
      left: e.left ?? null,
    }));

  const tabHref = (nextTab: string) =>
    link("/hr", { tab: nextTab, year: String(year), h: nextTab === "directory" ? h : undefined });

  const turnoverChip = (val: number | null) => {
    if (val === null) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = val >= 18 ? "bad" : val >= 12 ? "warn" : "good";
    return <span className={`chip ${cls} plain num`}>{fmt(val, 1)}%</span>;
  };

  const headcountBadge = headcount
    ? `${MONTHS[Number(headcount.month.slice(5)) - 1]} ${headcount.month.slice(0, 4)}`
    : null;

  return (
    <>
      {/* Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <nav className="tabs" aria-label={translate("HR views")}>
            {TABS.map(([k, label]) => (
              <Link key={k} href={tabHref(k)} aria-pressed={tab === k} style={{ textDecoration: "none" }}>
                {translate(label)}
              </Link>
            ))}
          </nav>
        </div>

        <div className="bank-toolbar-right">
          {years.length > 1 && (
            <YearSelect years={years} value={year} base={link("/hr", { tab, h })} />
          )}
          {headcountBadge && (
            <span className="chip plain">
              {translate("Headcount")}: {headcountBadge}
            </span>
          )}
        </div>
      </div>

      {/* 5-Card HR Owner KPI Ribbon */}
      <div className="kpis">
        <Kpi
          label={translate("Active employees")}
          value={headcount ? fmt(headcount.total) : "—"}
          delta={headcountBadge ? `${headcountBadge} · ${translate("department headcount files")}` : undefined}
          href={tabHref("directory")}
        />
        <Kpi
          label={`${translate("Joined")} ${year}`}
          value={fmt(totalJoined)}
          delta={`${fmt(totalJoined / elapsedMonths, 1)} / ${translate("mo")}`}
          up={totalJoined > 0 ? true : undefined}
          href={tabHref("movements")}
        />
        <Kpi
          label={`${translate("Left")} ${year}`}
          value={fmt(totalLeft)}
          delta={`${fmt(totalLeft / elapsedMonths, 1)} / ${translate("mo")}`}
          up={totalLeft === 0 ? true : undefined}
          href={tabHref("movements")}
        />
        <Kpi
          label={translate("Net headcount")}
          value={`${netDelta >= 0 ? "+" : "−"}${fmt(Math.abs(netDelta))}`}
          delta={translate("Joined − Left")}
          up={netDelta >= 0}
        />
        <Kpi
          label={translate("Turnover rate")}
          value={turnoverPct !== null ? `${fmt(turnoverPct, 1)}%` : "—"}
          delta={retentionPct !== null ? `${fmt(retentionPct, 1)}% ${translate("retained")}` : undefined}
          up={turnoverPct !== null ? turnoverPct <= 12 : undefined}
        />
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="grid">
          <Panel span={7} title={`${translate("Joiners and leavers")} · ${year}`}>
            {staff.length ? (
              <HrMovementsChart year={year} joiners={moves.joiners} leavers={moves.leavers} />
            ) : (
              <p className="empty">{translate("No staff lists uploaded yet")}</p>
            )}
          </Panel>

          <Panel
            span={5}
            title={translate("Active headcount by company")}
            src={headcount ? `${fmt(headcount.total)} ${translate("total")}` : undefined}
          >
            {!headcount ? (
              <p className="empty">{translate("No headcount files loaded yet")}</p>
            ) : (
              <>
                <div style={{ display: "grid", gap: 6 }}>
                  {companies
                    .filter(([, count]) => count > 0)
                    .slice(0, 6)
                    .map(([name, count]) => {
                      const shareVal = activeTotal > 0 ? (count / activeTotal) * 100 : 0;
                      return (
                        <Link
                          key={name}
                          href={link("/hr", { tab: "directory", year: String(year), h: name })}
                          className="bank-util-row"
                        >
                          <div className="bank-util-head">
                            <span style={{ fontWeight: 600, color: "var(--ink)" }}>{name}</span>
                            <span className="num">
                              <strong>{fmt(count)}</strong>{" "}
                              <span style={{ color: "var(--muted)" }}>({fmt(shareVal, 1)}%)</span>
                            </span>
                          </div>
                          <div className="bank-util-track">
                            <div className="bank-util-fill" style={{ width: `${Math.max(2, shareVal)}%` }} />
                          </div>
                        </Link>
                      );
                    })}
                </div>
                {retentionPct !== null && (
                  <div className="bank-contingent" style={{ fontSize: 12 }}>
                    <span style={{ color: "var(--muted)" }}>{translate("Group retention rate")}</span>
                    <strong className="num up">{fmt(retentionPct, 1)}%</strong>
                  </div>
                )}
              </>
            )}
          </Panel>

          <Panel span={7} title={`${translate("Hiring & turnover by company")} · ${year}`}>
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>{translate("Company")}</th>
                    <th className="n">{translate("Active")}</th>
                    <th className="n">{translate("Joined")}</th>
                    <th className="n">{translate("Left")}</th>
                    <th className="n">{translate("Net")}</th>
                    <th className="n">{translate("Turnover")}</th>
                  </tr>
                </thead>
                <tbody>
                  {companyScorecard.length ? (
                    companyScorecard.map((r) => (
                      <tr key={r.name}>
                        <td>
                          <Link
                            href={link("/hr", { tab: "directory", year: String(year), h: r.name })}
                            className="bank-row-link"
                          >
                            <span>{r.name}</span>
                            <span style={{ color: "var(--muted)" }} aria-hidden="true">›</span>
                          </Link>
                        </td>
                        <td className="n num" style={{ color: "var(--muted)" }}>{r.active ? fmt(r.active) : "—"}</td>
                        <td className="n num up">{r.joiners ? `+${fmt(r.joiners)}` : "—"}</td>
                        <td className="n num down">{r.leavers ? `−${fmt(r.leavers)}` : "—"}</td>
                        <td className={`n num${r.net >= 0 ? " up" : " down"}`} style={{ fontWeight: 600 }}>
                          {r.net === 0 ? "0" : `${r.net > 0 ? "+" : "−"}${fmt(Math.abs(r.net))}`}
                        </td>
                        <td className="n">{turnoverChip(r.turn)}</td>
                      </tr>
                    ))
                  ) : (
                    <Empty cols={6} text="—" />
                  )}
                </tbody>
                {companyScorecard.length > 1 && (
                  <tfoot>
                    <tr>
                      <td>{translate("Group total")}</td>
                      <td className="n num">{activeTotal ? fmt(activeTotal) : "—"}</td>
                      <td className="n num up">+{fmt(totalJoined)}</td>
                      <td className="n num down">−{fmt(totalLeft)}</td>
                      <td className={`n num${netDelta >= 0 ? " up" : " down"}`}>
                        {netDelta >= 0 ? `+${fmt(netDelta)}` : `−${fmt(Math.abs(netDelta))}`}
                      </td>
                      <td className="n">{turnoverChip(turnoverPct)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Panel>

          <Panel
            span={5}
            title={translate("Nationality breakdown")}
            src={natTotal > 0 ? `${fmt(natTotal)} ${translate("active on lists")}` : undefined}
          >
            {natRows.length === 0 ? (
              <p className="empty">{translate("No active staff records uploaded yet")}</p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {natRows.map(([nat, count]) => {
                  const shareVal = natTotal > 0 ? (count / natTotal) * 100 : 0;
                  return (
                    <div key={nat} className="bank-util-row" style={{ padding: "2px 0" }}>
                      <div className="bank-util-head">
                        <span style={{ fontWeight: 500, color: "var(--ink)" }}>{nat}</span>
                        <span className="num">
                          <strong>{fmt(count)}</strong>{" "}
                          <span style={{ color: "var(--muted)" }}>({fmt(shareVal, 1)}%)</span>
                        </span>
                      </div>
                      <div className="bank-util-track">
                        <div className="bank-util-fill" style={{ width: `${Math.max(2, shareVal)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 2: DIRECTORY */}
      {tab === "directory" && (
        <Panel
          title={translate("Employee directory")}
          src={translate("Counts from department headcount files; names from staff lists")}
        >
          <nav className="crumbs" aria-label="breadcrumb" style={{ marginBottom: 12 }}>
            {crumbs.length ? (
              <Link href={link("/hr", { tab: "directory", year: String(year) })}>{translate("All")}</Link>
            ) : (
              <span className="cur">{translate("All")}</span>
            )}
            {crumbs.map((c, i) => (
              <span key={c} style={{ display: "contents" }}>
                <i>›</i>
                {i < crumbs.length - 1 ? (
                  <Link href={link("/hr", { tab: "directory", year: String(year), h: crumbs.slice(0, i + 1).join("|") })}>
                    {c}
                  </Link>
                ) : (
                  <span className="cur">{c}</span>
                )}
              </span>
            ))}
          </nav>

          {!headcount ? (
            <p className="empty">{translate("No headcount files loaded yet")}</p>
          ) : company && !units.length ? (
            <p className="empty">
              No departments linked to {company} yet. Add them on the company page under Admin, Companies.
            </p>
          ) : !unit ? (
            <div className="drill">
              {list.map(([name, count]) => (
                <Link
                  key={name}
                  className="dr"
                  href={link("/hr", { tab: "directory", year: String(year), h: [...crumbs, name].join("|") })}
                >
                  <span className="lab">{name}</span>
                  <span className="track">
                    <span className="fill" style={{ width: `${(count / biggest) * 100}%` }} />
                  </span>
                  <span className="num" style={{ textAlign: "end" }}>{fmt(count)}</span>
                  <span className="chev" aria-hidden="true">›</span>
                </Link>
              ))}
            </div>
          ) : (
            <>
              <p className="note" style={{ marginBottom: 10 }}>
                {fmt(people.length)} {translate("of")} {fmt(unitCount)} {translate("are named on the staff lists")}
              </p>
              <div className="tw scroll">
                <table className="sticky-col sticky-head">
                  <thead>
                    <tr>
                      <th>{translate("Name")}</th>
                      <th>{translate("Employee ID")}</th>
                      <th>{translate("Job title")}</th>
                      <th>{translate("Nationality")}</th>
                      <th>{translate("Joined")}</th>
                      <th>{translate("Left")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((e) => (
                      <tr key={e.id}>
                        <td style={{ fontWeight: 600, color: "var(--ink)" }}>{e.name}</td>
                        <td className="mono">{e.id}</td>
                        <td>{e.designation}</td>
                        <td style={{ color: "var(--muted)" }}>{e.nationality}</td>
                        <td className="mono">{e.joined}</td>
                        <td className="mono" style={{ color: "var(--muted)" }}>{e.left ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Panel>
      )}

      {/* TAB 3: STAFF MOVEMENTS */}
      {tab === "movements" && (
        <Panel
          title={translate("Staff movements")}
          src={`${fmt(staffMovements.length)} ${translate("records")}`}
        >
          <HrMovementsTable
            rows={staffMovements}
            text={{
              all: translate("All records"),
              active: translate("Active"),
              left: translate("Leavers"),
              searchPlaceholder: translate("Search name, ID, title, company..."),
              employee: translate("Employee"),
              companyDept: translate("Company & department"),
              jobTitle: translate("Job title"),
              nationality: translate("Nationality"),
              joined: translate("Joined"),
              leftDate: translate("Left"),
              status: translate("Status"),
              statusActive: translate("Active"),
              statusLeft: translate("Left"),
              showRemaining: translate("Show remaining"),
              empty: translate("No staff records match this filter"),
            }}
          />
        </Panel>
      )}
    </>
  );
}
