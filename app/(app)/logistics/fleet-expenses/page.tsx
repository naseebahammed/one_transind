import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { fmt, MONTHS, money } from "@/lib/format";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import type { FleetExpenseScope } from "@/lib/fleet-expenses";
import { listFleetExpenses } from "@/lib/fleet-expense-records";
import { YearSelect } from "@/components/YearSelect";
import { Kpi, Panel } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Fleet expenses · One Transind" };
type Params = Promise<{ year?: string; scope?: string }>;

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<PageSkeleton kpis={4} hasFilters panels={2} />}><Content searchParams={searchParams} /></Suspense>;
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("logistics");
  const translate = translator(await getLanguage());
  const all = await listFleetExpenses();
  if (!all.length) {
    return (
      <>
        <p><Link href="/logistics" className="btn" style={{ textDecoration: "none" }}>{translate("‹ Logistics")}</Link></p>
        <p className="empty">No fleet expense reports imported yet. They load automatically from the reports mailbox.</p>
      </>
    );
  }

  const sp = await searchParams;
  const availableScopes = [...new Set(all.map((r) => r.scope))];
  const scope: FleetExpenseScope = sp.scope === "trading" && availableScopes.includes("trading")
    ? "trading"
    : availableScopes.includes("group")
      ? "group"
      : availableScopes[0];

  const scoped = all.filter((r) => r.scope === scope);
  const currentYear = currentCalendarPeriod().year;
  const years = [...new Set([...scoped.map((r) => r.year), currentYear])].sort((a, b) => b - a);
  const askedYear = Number(sp.year);
  const year = years.includes(askedYear) ? askedYear : currentYear;
  const rows = scoped.filter((r) => r.year === year);

  const totals = rows.reduce(
    (acc, r) => ({
      maintenance: acc.maintenance + r.maintenance,
      amc: acc.amc + r.amc,
      fuel: acc.fuel + r.fuel,
      insurance: acc.insurance + r.insurance,
      vehicleLegal: acc.vehicleLegal + r.vehicleLegal,
      total: acc.total + r.total,
    }),
    { maintenance: 0, amc: 0, fuel: 0, insurance: 0, vehicleLegal: 0, total: 0 },
  );

  const share = (part: number) => (totals.total > 0 ? `${fmt((part / totals.total) * 100, 1)}%` : "—");

  const byMonthMap = new Map<number, { month: number; maintenance: number; amc: number; fuel: number; insurance: number; vehicleLegal: number; total: number }>();
  for (const r of rows) {
    let m = byMonthMap.get(r.month);
    if (!m) {
      m = { month: r.month, maintenance: 0, amc: 0, fuel: 0, insurance: 0, vehicleLegal: 0, total: 0 };
      byMonthMap.set(r.month, m);
    }
    m.maintenance += r.maintenance;
    m.amc += r.amc;
    m.fuel += r.fuel;
    m.insurance += r.insurance;
    m.vehicleLegal += r.vehicleLegal;
    m.total += r.total;
  }
  const byMonth = [...byMonthMap.values()].sort((a, b) => a.month - b.month);

  const byDivisionMap = new Map<string, { division: string; vehicles: Set<string>; maintenance: number; amc: number; fuel: number; insurance: number; vehicleLegal: number; total: number }>();
  for (const r of rows) {
    const div = r.division || (scope === "trading" ? "Allocations & overhead" : "Unassigned");
    let d = byDivisionMap.get(div);
    if (!d) {
      d = { division: div, vehicles: new Set(), maintenance: 0, amc: 0, fuel: 0, insurance: 0, vehicleLegal: 0, total: 0 };
      byDivisionMap.set(div, d);
    }
    d.vehicles.add(r.plateNo);
    d.maintenance += r.maintenance;
    d.amc += r.amc;
    d.fuel += r.fuel;
    d.insurance += r.insurance;
    d.vehicleLegal += r.vehicleLegal;
    d.total += r.total;
  }
  const byDivision = [...byDivisionMap.values()]
    .map((d) => ({ ...d, vehicles: d.vehicles.size }))
    .sort((a, b) => b.total - a.total);

  const byVehicleMap = new Map<string, { plateNo: string; vehicleType: string; division: string; maintenance: number; amc: number; fuel: number; insurance: number; vehicleLegal: number; total: number }>();
  for (const r of rows) {
    let v = byVehicleMap.get(r.plateNo);
    if (!v) {
      v = { plateNo: r.plateNo, vehicleType: r.vehicleType, division: r.division, maintenance: 0, amc: 0, fuel: 0, insurance: 0, vehicleLegal: 0, total: 0 };
      byVehicleMap.set(r.plateNo, v);
    }
    if (!v.vehicleType && r.vehicleType) v.vehicleType = r.vehicleType;
    if (!v.division && r.division) v.division = r.division;
    v.maintenance += r.maintenance;
    v.amc += r.amc;
    v.fuel += r.fuel;
    v.insurance += r.insurance;
    v.vehicleLegal += r.vehicleLegal;
    v.total += r.total;
  }
  const byVehicle = [...byVehicleMap.values()].sort((a, b) => b.total - a.total);

  const isTrading = scope === "trading";
  const periodLabel = byMonth.length
    ? `${MONTHS[byMonth[0].month - 1]}–${MONTHS[byMonth[byMonth.length - 1].month - 1]} ${year}`
    : String(year);

  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <Link href="/logistics" className="btn" style={{ textDecoration: "none" }}>{translate("‹ Logistics")}</Link>
        {availableScopes.includes("group") && (
          <Link
            href={`/logistics/fleet-expenses?scope=group&year=${year}`}
            className={`btn${scope === "group" ? " primary" : ""}`}
            style={{ textDecoration: "none" }}
          >
            {translate("Group fleet")}
          </Link>
        )}
        {availableScopes.includes("trading") && (
          <Link
            href={`/logistics/fleet-expenses?scope=trading&year=${year}`}
            className={`btn${scope === "trading" ? " primary" : ""}`}
            style={{ textDecoration: "none" }}
          >
            {translate("Trading Co. fleet")}
          </Link>
        )}
        <YearSelect years={years} value={year} base={`/logistics/fleet-expenses?scope=${scope}`} />
      </div>

      <div className="kpis">
        <Kpi
          label={`${translate("Fleet expenses")} · ${periodLabel}`}
          value={`${money(totals.total)} QAR`}
          delta={`${fmt(byVehicle.length)} ${translate("vehicles / items")}`}
        />
        <Kpi label={translate("Fuel")} value={`${money(totals.fuel)} QAR`} delta={share(totals.fuel)} />
        <Kpi
          label={isTrading ? translate("Maintenance") : translate("Maintenance & AMC")}
          value={`${money(totals.maintenance + totals.amc)} QAR`}
          delta={share(totals.maintenance + totals.amc)}
        />
        <Kpi
          label={isTrading ? translate("Insurance & legal") : translate("Insurance")}
          value={`${money(totals.insurance + totals.vehicleLegal)} QAR`}
          delta={share(totals.insurance + totals.vehicleLegal)}
        />
      </div>

      <div className="grid">
        <Panel span={6} title={translate("By month")} src={periodLabel}>
          <div className="tw compact"><table>
            <thead>
              <tr>
                <th>{translate("Month")}</th>
                <th className="n">{translate("Fuel")}</th>
                <th className="n">{translate("Maintenance")}</th>
                {!isTrading && <th className="n">{translate("AMC")}</th>}
                <th className="n">{translate("Insurance")}</th>
                {isTrading && <th className="n">{translate("Legal")}</th>}
                <th className="n">{translate("Total (QAR)")}</th>
              </tr>
            </thead>
            <tbody>
              {byMonth.map((m) => (
                <tr key={m.month}>
                  <td>{MONTHS[m.month - 1]}</td>
                  <td className="n num">{money(m.fuel)}</td>
                  <td className="n num">{money(m.maintenance)}</td>
                  {!isTrading && <td className="n num">{m.amc > 0 ? money(m.amc) : "—"}</td>}
                  <td className="n num">{m.insurance > 0 ? money(m.insurance) : "—"}</td>
                  {isTrading && <td className="n num">{m.vehicleLegal > 0 ? money(m.vehicleLegal) : "—"}</td>}
                  <td className="n num">{money(m.total)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>

        <Panel span={6} title={translate("By division")} src={`${fmt(byDivision.length)} ${translate("divisions")}`}>
          <div className="tw compact scroll"><table>
            <thead>
              <tr>
                <th>{translate("Division")}</th>
                <th className="n">{translate("Vehicles")}</th>
                <th className="n">{translate("Fuel")}</th>
                <th className="n">{isTrading ? translate("Maintenance") : translate("Maint. & AMC")}</th>
                <th className="n">{isTrading ? translate("Ins. & legal") : translate("Insurance")}</th>
                <th className="n">{translate("Total (QAR)")}</th>
                <th className="n">{translate("Share")}</th>
              </tr>
            </thead>
            <tbody>
              {byDivision.map((d) => (
                <tr key={d.division}>
                  <td>{d.division}</td>
                  <td className="n num">{fmt(d.vehicles)}</td>
                  <td className="n num">{money(d.fuel)}</td>
                  <td className="n num">{money(d.maintenance + d.amc)}</td>
                  <td className="n num">{d.insurance + d.vehicleLegal > 0 ? money(d.insurance + d.vehicleLegal) : "—"}</td>
                  <td className="n num">{money(d.total)}</td>
                  <td className="n num">{share(d.total)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>

        <Panel span={12} title={translate("By vehicle / item")} src={`${fmt(byVehicle.length)} ${translate("entries")} · ${periodLabel}`}>
          <div className="tw compact scroll"><table>
            <thead>
              <tr>
                <th>{translate("Plate / Item")}</th>
                {isTrading && <th>{translate("Type")}</th>}
                <th>{translate("Division")}</th>
                <th className="n">{translate("Fuel")}</th>
                <th className="n">{translate("Maintenance")}</th>
                {!isTrading && <th className="n">{translate("AMC")}</th>}
                <th className="n">{translate("Insurance")}</th>
                {isTrading && <th className="n">{translate("Legal")}</th>}
                <th className="n">{translate("Total (QAR)")}</th>
              </tr>
            </thead>
            <tbody>
              {byVehicle.map((v) => (
                <tr key={v.plateNo}>
                  <td className="mono">{v.plateNo}</td>
                  {isTrading && <td>{v.vehicleType || "—"}</td>}
                  <td>{v.division || (isTrading ? "Allocations & overhead" : "Unassigned")}</td>
                  <td className="n num">{v.fuel > 0 ? money(v.fuel) : "—"}</td>
                  <td className="n num">{v.maintenance > 0 ? money(v.maintenance) : "—"}</td>
                  {!isTrading && <td className="n num">{v.amc > 0 ? money(v.amc) : "—"}</td>}
                  <td className="n num">{v.insurance > 0 ? money(v.insurance) : "—"}</td>
                  {isTrading && <td className="n num">{v.vehicleLegal > 0 ? money(v.vehicleLegal) : "—"}</td>}
                  <td className="n num">{money(v.total)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>
      </div>
    </>
  );
}
