import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getOverview, getRoutes } from "@/lib/data";
import { fmt, MONTHS, money, pct } from "@/lib/format";
import { translator, type Language } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { getFleetExpenseSummary } from "@/lib/fleet-expense-records";
import { getLogisticsOverview } from "@/lib/manual-report-records";
import { getPendingDelivery, type PendingDelivery } from "@/lib/pending-delivery";
import { getWarehouseSummary } from "@/lib/warehouse-summary";
import { Kpi, Panel } from "@/components/ui";
import { KpiSkeleton, PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Logistics · One Transind" };

// Keep the panels short: show the biggest 8 rows and fold the rest into one "Other" row where applicable.
const TOP_ROWS = 8;

export default function Page() {
  return <Suspense fallback={<PageSkeleton kpis={4} panels={2} />}><Content /></Suspense>;
}

async function RouteKpis({
  overviewPromise,
  routesPromise,
  manualOutlets,
  language,
}: {
  overviewPromise: ReturnType<typeof getOverview>;
  routesPromise: ReturnType<typeof getRoutes>;
  manualOutlets: number | null;
  language: Language;
}) {
  const [o, d] = await Promise.all([overviewPromise, routesPromise]);
  const translate = translator(language);
  const label = `${MONTHS[o.month]} ${d.year}`;
  const outletsFromErp = d.outletsReached > 0 ? d.outletsReached : null;
  const outletsVal = manualOutlets ?? outletsFromErp;
  return (
    <>
      {outletsVal !== null && (
        <Kpi
          label={translate("Outlets reached")}
          value={fmt(outletsVal)}
          delta={manualOutlets == null ? `${translate("Delivered")} · ${label}` : undefined}
        />
      )}
      {d.activeDrivers > 0 && <Kpi label={translate("Active drivers")} value={fmt(d.activeDrivers)} delta={label} />}
    </>
  );
}

async function PendingDeliveryKpi({ pendingPromise, language }: { pendingPromise: Promise<PendingDelivery | null>; language: Language }) {
  const pending = await pendingPromise;
  if (!pending || pending.invoices <= 0) return null;
  const translate = translator(language);
  return (
    <Kpi
      label={translate("Pending delivery")}
      value={money(pending.value)}
      delta={`${fmt(pending.invoices)} ${translate("invoices")} · ${translate("oldest")} ${fmt(pending.oldestDays)} ${translate("days")}`}
    />
  );
}

async function PendingDeliveryPanels({ pendingPromise, language }: { pendingPromise: Promise<PendingDelivery | null>; language: Language }) {
  const pending = await pendingPromise;
  if (!pending || pending.invoices <= 0) return null;
  const translate = translator(language);
  return (
    <>
      {[[translate("Pending delivery by salesman"), translate("Salesman"), pending.bySalesman], [translate("Pending delivery by driver"), translate("Driver"), pending.byDriver]].map(([title, head, rows]) => (
        <Panel key={String(title)} span={6} title={title as string} src={translate("Invoices not yet converted to a delivery order")}>
          <div className="tw compact"><table>
            <thead><tr><th>{head as string}</th><th className="n">{translate("Invoices")}</th><th className="n">{translate("Oldest (days)")}</th><th className="n">{translate("Value (QAR)")}</th></tr></thead>
            <tbody>{(rows as typeof pending.bySalesman).map((r) => <tr key={r.name}><td>{r.name}</td><td className="n num">{fmt(r.invoices)}</td><td className="n num">{fmt(r.oldestDays)}</td><td className="n num">{money(r.value)}</td></tr>)}</tbody>
          </table></div>
        </Panel>
      ))}
    </>
  );
}

async function RoutesAndDriversPanels({
  overviewPromise,
  routesPromise,
  language,
}: {
  overviewPromise: ReturnType<typeof getOverview>;
  routesPromise: ReturnType<typeof getRoutes>;
  language: Language;
}) {
  const [o, d] = await Promise.all([overviewPromise, routesPromise]);
  const translate = translator(language);
  const label = `${MONTHS[o.month]} ${d.year}`;
  return (
    <>
      <Panel span={6} title={`${translate("Routes")} · ${label}`}>
        <div className="tw"><table>
          <thead><tr><th>{translate("Route")}</th><th className="n">{translate("Drivers")}</th><th className="n">{translate("Documents")}</th><th className="n">{translate("Sales")}</th><th className="n">{translate("vs prev. month")}</th></tr></thead>
          <tbody>{d.routes.map((r) => (
            <tr key={r.key}><td>{r.key}</td><td className="n num">{r.drivers}</td><td className="n num">{fmt(r.docs)}</td><td className="n num">{fmt(r.value)}</td>
              <td className={`n num ${pct(r.value, r.lastMonth) >= 0 ? "up" : "down"}`}>{r.lastMonth ? `${fmt(pct(r.value, r.lastMonth), 1)}%` : "—"}</td></tr>
          ))}</tbody>
        </table></div>
      </Panel>
      <Panel span={6} title={`${translate("Top drivers")} · ${label}`}>
        <div className="tw compact"><table>
          <thead><tr><th>{translate("Driver")}</th><th className="n">{translate("Customers")}</th><th className="n">{translate("Documents")}</th><th className="n">{translate("Sales")}</th></tr></thead>
          <tbody>{d.drivers.slice(0, TOP_ROWS).map((r) => <tr key={r.name}><td>{r.name}</td><td className="n num">{r.customers}</td><td className="n num">{fmt(r.docs)}</td><td className="n num">{fmt(r.value)}</td></tr>)}</tbody>
        </table></div>
      </Panel>
    </>
  );
}

async function Content() {
  await connection();
  await requireUser("logistics");
  // Kick off slow ERP route/driver and pending-delivery queries immediately so they stream in while warehouse & fleet panels paint first.
  const overviewPromise = getOverview();
  const routesPromise = overviewPromise.then((ov) => getRoutes(ov.month));
  const pendingPromise = getPendingDelivery().catch(() => null); // the ERP view only exists on the live server
  const [language, logistics, warehouseSummary, fleetExpenses] = await Promise.all([
    getLanguage(),
    getLogisticsOverview(),
    getWarehouseSummary(),
    getFleetExpenseSummary("group"),
  ]);
  const translate = translator(language);
  const { kpis, fleet, shipments, warehouses, customs } = logistics;
  const fleetVal = kpis?.fleetCount ?? (fleet.length ? fleet.length : null);
  const onRouteVal = kpis?.onRouteCount ?? (fleet.length ? fleet.filter((v) => v.status.toLowerCase() === "on route").length : null);
  const hasFmcgStock = warehouseSummary.locations.length > 0;
  const hasExpiry = warehouseSummary.locations.some((loc) => loc.expiringCost90d > 0);
  const topLocations = warehouseSummary.locations.slice(0, TOP_ROWS);
  const otherLocations = warehouseSummary.locations.slice(TOP_ROWS);
  const sumOther = (pick: (loc: (typeof otherLocations)[number]) => number) => otherLocations.reduce((total, loc) => total + pick(loc), 0);
  const topDivisions = fleetExpenses ? fleetExpenses.byDivision.slice(0, TOP_ROWS) : [];
  const otherDivisions = fleetExpenses ? fleetExpenses.byDivision.slice(TOP_ROWS) : [];
  const sumOtherDiv = (pick: (d: (typeof otherDivisions)[number]) => number) => otherDivisions.reduce((total, d) => total + pick(d), 0);
  const fleetPeriod = fleetExpenses
    ? `${MONTHS[fleetExpenses.months[0] - 1]}–${MONTHS[fleetExpenses.months[fleetExpenses.months.length - 1] - 1]} ${fleetExpenses.year}`
    : "";

  return (
    <>
      <p style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Link href="/logistics/profitability" className="btn" style={{ textDecoration: "none" }}>{translate("Profitability →")}</Link>
        <Link href="/logistics/fleet-expenses" className="btn" style={{ textDecoration: "none" }}>{translate("Fleet expenses →")}</Link>
      </p>
      <div className="kpis">
        {fleetVal !== null && <Kpi label={translate("Fleet")} value={fmt(fleetVal)} />}
        {onRouteVal !== null && <Kpi label={translate("On route")} value={fmt(onRouteVal)} />}
        {fleetExpenses && (
          <Kpi
            label={translate("Fleet expenses")}
            value={`${money(fleetExpenses.totals.total)} QAR`}
            delta={`${fmt(fleetExpenses.vehicles)} ${translate("vehicles")} · ${fleetPeriod}`}
          />
        )}
        <Suspense fallback={<><KpiSkeleton /><KpiSkeleton /></>}>
          <RouteKpis overviewPromise={overviewPromise} routesPromise={routesPromise} manualOutlets={kpis?.outletsReached ?? null} language={language} />
        </Suspense>
        <Suspense fallback={null}>
          <PendingDeliveryKpi pendingPromise={pendingPromise} language={language} />
        </Suspense>
      </div>
      <div className="grid">
        {shipments.length > 0 && <Panel span={12} title={translate("Shipments")}>
          <div className="tw"><table className="sticky-col">
            <thead><tr><th>{translate("ID")}</th><th>{translate("To")}</th><th>{translate("Temperature")}</th><th>{translate("Vehicle")}</th><th>{translate("ETA")}</th><th>{translate("Status")}</th></tr></thead>
            <tbody>
              {shipments.map((s) => (
                <tr key={s.id}>
                  <td className="mono">{s.shipmentCode}</td>
                  <td>{s.destination}</td>
                  <td>{s.temperature || "—"}</td>
                  <td>{s.vehicle || "—"}</td>
                  <td>{s.eta || "—"}</td>
                  <td>
                    <span className={`chip ${s.status === "Late" ? "bad" : s.status === "Delivered" || s.status === "On time" ? "good" : "plain"}`}>
                      {translate(s.status)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>}
        <Suspense fallback={null}>
          <PendingDeliveryPanels pendingPromise={pendingPromise} language={language} />
        </Suspense>
        {(hasFmcgStock || warehouses.length > 0) && <Panel
          span={12}
          title={translate("Warehouses")}
          src={hasFmcgStock && warehouseSummary.latestAsOf ? `${translate("FMCG stock")} · ${translate("As of")} ${warehouseSummary.latestAsOf}` : undefined}
        >
          {hasFmcgStock && (
            <div className="tw compact"><table>
              <thead>
                <tr>
                  <th>{translate("Location")}</th>
                  <th className="n">{translate("SKUs")}</th>
                  <th className="n">{translate("Balance qty")}</th>
                  <th className="n">{translate("Allocated qty")}</th>
                  <th className="n">{translate("Value (QAR)")}</th>
                  {hasExpiry && <th className="n">{translate("Expiring ≤90d")}</th>}
                </tr>
              </thead>
              <tbody>
                {topLocations.map((loc) => (
                  <tr key={loc.location}>
                    <td>{loc.location}</td>
                    <td className="n num">{fmt(loc.itemCount)}</td>
                    <td className="n num">{fmt(loc.qtyBalance)}</td>
                    <td className="n num">{fmt(loc.qtyAllocated)}</td>
                    <td className="n num">{money(loc.stockValue)}</td>
                    {hasExpiry && <td className="n num">{loc.expiringCost90d > 0 ? money(loc.expiringCost90d) : "—"}</td>}
                  </tr>
                ))}
                {otherLocations.length > 0 && (
                  <tr>
                    <td>{translate("Other")} ({otherLocations.length} {translate("locations")})</td>
                    <td className="n num">{fmt(sumOther((loc) => loc.itemCount))}</td>
                    <td className="n num">{fmt(sumOther((loc) => loc.qtyBalance))}</td>
                    <td className="n num">{fmt(sumOther((loc) => loc.qtyAllocated))}</td>
                    <td className="n num">{money(sumOther((loc) => loc.stockValue))}</td>
                    {hasExpiry && <td className="n num">{sumOther((loc) => loc.expiringCost90d) > 0 ? money(sumOther((loc) => loc.expiringCost90d)) : "—"}</td>}
                  </tr>
                )}
              </tbody>
            </table></div>
          )}
          {warehouses.length > 0 && (
            <div className="tw" style={hasFmcgStock ? { marginTop: 14 } : undefined}><table>
              <thead><tr><th>{translate("Warehouse")}</th><th>{translate("Zone")}</th><th className="n">{translate("Pallets")}</th><th>{translate("Status")}</th></tr></thead>
              <tbody>{warehouses.map((w) => (
                <tr key={w.id}>
                  <td>{w.name}{w.location ? <small style={{ display: "block", color: "var(--muted)" }}>{w.location}</small> : null}</td>
                  <td>{w.temperatureZone}</td>
                  <td className="n num">{fmt(w.occupiedPallets)} / {fmt(w.capacityPallets)}</td>
                  <td><span className={`chip ${w.status === "Operational" ? "good" : "warn"}`}>{translate(w.status)}</span></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Panel>}
        {(fleet.length > 0 || customs.length > 0) && <Panel span={6} title={fleet.length ? translate("Fleet") : translate("Customs clearance")}>
          {fleet.length > 0 && (
            <div className="tw"><table>
              <thead><tr><th>{translate("Vehicle")}</th><th>{translate("Driver")}</th><th>{translate("Route")}</th><th>{translate("Temp")}</th><th>{translate("Status")}</th></tr></thead>
              <tbody>{fleet.map((v) => (
                <tr key={v.id}>
                  <td className="mono">{v.vehicleNo}{v.vehicleType ? <small style={{ display: "block", color: "var(--muted)" }}>{v.vehicleType}</small> : null}</td>
                  <td>{v.driverName || "—"}</td>
                  <td>{v.route || "—"}</td>
                  <td>{v.temperatureMode}</td>
                  <td><span className={`chip ${v.status === "On route" ? "good" : v.status === "Maintenance" ? "warn" : "plain"}`}>{translate(v.status)}</span></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {customs.length > 0 && <>
          {fleet.length > 0 && <header style={{ marginTop: 18 }}><h2>{translate("Customs clearance")}</h2></header>}
          <div className="tw"><table>
            <thead><tr><th>{translate("Bill of lading")}</th><th>{translate("Customer")}</th><th>{translate("Status")}</th></tr></thead>
            <tbody>
              {customs.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{c.bolNo}{c.port || c.eta ? <small style={{ display: "block", color: "var(--muted)" }}>{[c.port, c.eta].filter(Boolean).join(" · ")}</small> : null}</td>
                  <td>{c.customer}</td>
                  <td><span className={`chip ${c.status === "Cleared" ? "good" : c.status === "Held" ? "bad" : "warn"}`}>{translate(c.status)}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
          </>}
        </Panel>}
        {fleetExpenses && (
          <>
            <Panel
              span={6}
              title={translate("Fleet expenses by division")}
              src={`${fleetPeriod} · ${fmt(fleetExpenses.vehicles)} ${translate("vehicles")}`}
            >
              <div className="tw compact"><table>
                <thead>
                  <tr>
                    <th>{translate("Division")}</th>
                    <th className="n">{translate("Vehicles")}</th>
                    <th className="n">{translate("Fuel")}</th>
                    <th className="n">{translate("Maint. & AMC")}</th>
                    <th className="n">{translate("Insurance")}</th>
                    <th className="n">{translate("Total (QAR)")}</th>
                  </tr>
                </thead>
                <tbody>
                  {topDivisions.map((d) => (
                    <tr key={d.division}>
                      <td>{d.division}</td>
                      <td className="n num">{fmt(d.vehicles)}</td>
                      <td className="n num">{money(d.fuel)}</td>
                      <td className="n num">{money(d.maintenance + d.amc)}</td>
                      <td className="n num">{d.insurance > 0 ? money(d.insurance) : "—"}</td>
                      <td className="n num">{money(d.total)}</td>
                    </tr>
                  ))}
                  {otherDivisions.length > 0 && (
                    <tr>
                      <td>{translate("Other")} ({otherDivisions.length})</td>
                      <td className="n num">{fmt(sumOtherDiv((d) => d.vehicles))}</td>
                      <td className="n num">{money(sumOtherDiv((d) => d.fuel))}</td>
                      <td className="n num">{money(sumOtherDiv((d) => d.maintenance + d.amc))}</td>
                      <td className="n num">{sumOtherDiv((d) => d.insurance) > 0 ? money(sumOtherDiv((d) => d.insurance)) : "—"}</td>
                      <td className="n num">{money(sumOtherDiv((d) => d.total))}</td>
                    </tr>
                  )}
                </tbody>
              </table></div>
            </Panel>
            <Panel
              span={6}
              title={translate("Fleet expenses by month")}
              src={`${fleetExpenses.year} · ${money(fleetExpenses.totals.total)} QAR`}
            >
              <div className="tw compact"><table>
                <thead>
                  <tr>
                    <th>{translate("Month")}</th>
                    <th className="n">{translate("Fuel")}</th>
                    <th className="n">{translate("Maintenance")}</th>
                    <th className="n">{translate("AMC")}</th>
                    <th className="n">{translate("Insurance")}</th>
                    <th className="n">{translate("Total (QAR)")}</th>
                  </tr>
                </thead>
                <tbody>
                  {fleetExpenses.byMonth.map((m) => (
                    <tr key={m.month}>
                      <td>{MONTHS[m.month - 1]}</td>
                      <td className="n num">{money(m.fuel)}</td>
                      <td className="n num">{money(m.maintenance)}</td>
                      <td className="n num">{m.amc > 0 ? money(m.amc) : "—"}</td>
                      <td className="n num">{m.insurance > 0 ? money(m.insurance) : "—"}</td>
                      <td className="n num">{money(m.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </Panel>
          </>
        )}
        <Suspense fallback={<><PanelSkeleton span={6} height={240} /><PanelSkeleton span={6} height={240} /></>}>
          <RoutesAndDriversPanels overviewPromise={overviewPromise} routesPromise={routesPromise} language={language} />
        </Suspense>
      </div>
    </>
  );
}
