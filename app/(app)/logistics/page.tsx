import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getOverview, getRoutes } from "@/lib/data";
import { fmt, MONTHS, money, pct, sum } from "@/lib/format";
import { translator, type Language } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { getFleetExpenseSummary } from "@/lib/fleet-expense-records";
import { getLogisticsOverview } from "@/lib/manual-report-records";
import { getPendingDelivery, type PendingDelivery } from "@/lib/pending-delivery";
import { getWarehouseSummary } from "@/lib/warehouse-summary";
import { Kpi, Panel } from "@/components/ui";
import { KpiSkeleton, PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Logistics · One Transind" };

const TOP_ROWS = 8;
type Params = Promise<{ tab?: string }>;
const TABS = [
  ["overview", "Overview"],
  ["delivery", "Delivery & routes"],
  ["warehouse", "Warehouse & fleet"],
] as const;

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={5} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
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
          href="/logistics?tab=delivery"
        />
      )}
      {d.activeDrivers > 0 && (
        <Kpi
          label={translate("Active drivers")}
          value={fmt(d.activeDrivers)}
          delta={label}
          href="/logistics?tab=delivery"
        />
      )}
    </>
  );
}

async function PendingDeliveryKpi({
  pendingPromise,
  language,
}: {
  pendingPromise: Promise<PendingDelivery | null>;
  language: Language;
}) {
  const pending = await pendingPromise;
  if (!pending || pending.invoices <= 0) return null;
  const translate = translator(language);
  return (
    <Kpi
      label={translate("Pending delivery")}
      value={money(pending.value)}
      unit="QAR"
      delta={`${fmt(pending.invoices)} ${translate("invoices")} · ${translate("oldest")} ${fmt(pending.oldestDays)}d`}
      up={pending.oldestDays < 4}
      href="/logistics?tab=delivery"
    />
  );
}

async function PendingDeliveryPanels({
  pendingPromise,
  language,
}: {
  pendingPromise: Promise<PendingDelivery | null>;
  language: Language;
}) {
  const pending = await pendingPromise;
  if (!pending || pending.invoices <= 0) return null;
  const translate = translator(language);
  return (
    <>
      {[
        [translate("Pending delivery by salesman"), translate("Salesman"), pending.bySalesman],
        [translate("Pending delivery by driver"), translate("Driver"), pending.byDriver],
      ].map(([title, head, rows]) => {
        const list = rows as typeof pending.bySalesman;
        return (
          <Panel
            key={String(title)}
            span={6}
            title={title as string}
            src={translate("Invoices not yet converted to a delivery order")}
          >
            <div className="tw compact">
              <table>
                <thead>
                  <tr>
                    <th>{head as string}</th>
                    <th className="n">{translate("Invoices")}</th>
                    <th className="n">{translate("Oldest")}</th>
                    <th className="n">{translate("Value (QAR)")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.name}>
                      <td style={{ fontWeight: 500, color: "var(--ink)" }}>{r.name}</td>
                      <td className="n num" style={{ color: "var(--muted)" }}>{fmt(r.invoices)}</td>
                      <td className="n">
                        <span className={`chip ${r.oldestDays >= 4 ? "bad" : "warn"} plain num`}>
                          {fmt(r.oldestDays)}d
                        </span>
                      </td>
                      <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{money(r.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        );
      })}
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
  const totDrivers = sum(d.routes.map((r) => r.drivers));
  const totDocs = sum(d.routes.map((r) => r.docs));
  const totVal = sum(d.routes.map((r) => r.value));
  const totPrev = sum(d.routes.map((r) => r.lastMonth));

  return (
    <>
      <Panel span={6} title={`${translate("Routes")} · ${label}`} src="QAR">
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th>{translate("Route")}</th>
                <th className="n">{translate("Drivers")}</th>
                <th className="n">{translate("Documents")}</th>
                <th className="n">{translate("Sales")}</th>
                <th className="n">{translate("vs prev. month")}</th>
              </tr>
            </thead>
            <tbody>
              {d.routes.map((r) => (
                <tr key={r.key}>
                  <td style={{ fontWeight: 600, color: "var(--ink)" }}>{r.key}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{r.drivers}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{fmt(r.docs)}</td>
                  <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(r.value)}</td>
                  <td className={`n num ${pct(r.value, r.lastMonth) >= 0 ? "up" : "down"}`}>
                    {r.lastMonth ? `${pct(r.value, r.lastMonth) >= 0 ? "▲" : "▼"} ${fmt(Math.abs(pct(r.value, r.lastMonth)), 1)}%` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            {d.routes.length > 1 && (
              <tfoot>
                <tr>
                  <td>{translate("Total")}</td>
                  <td className="n num">{fmt(totDrivers)}</td>
                  <td className="n num">{fmt(totDocs)}</td>
                  <td className="n num">{fmt(totVal)}</td>
                  <td className={`n num ${totPrev ? (pct(totVal, totPrev) >= 0 ? "up" : "down") : ""}`}>
                    {totPrev ? `${pct(totVal, totPrev) >= 0 ? "▲" : "▼"} ${fmt(Math.abs(pct(totVal, totPrev)), 1)}%` : "—"}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>
      <Panel span={6} title={`${translate("Top drivers")} · ${label}`} src="QAR">
        <div className="tw compact">
          <table>
            <thead>
              <tr>
                <th>{translate("Driver")}</th>
                <th className="n">{translate("Customers")}</th>
                <th className="n">{translate("Documents")}</th>
                <th className="n">{translate("Sales")}</th>
                <th className="n">{translate("Avg / doc")}</th>
              </tr>
            </thead>
            <tbody>
              {d.drivers.slice(0, TOP_ROWS).map((r) => (
                <tr key={r.name}>
                  <td style={{ fontWeight: 500, color: "var(--ink)" }}>{r.name}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{r.customers}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{fmt(r.docs)}</td>
                  <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(r.value)}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{r.docs > 0 ? fmt(Math.round(r.value / r.docs)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("logistics");

  const overviewPromise = getOverview();
  const routesPromise = overviewPromise.then((ov) => getRoutes(ov.month));
  const pendingPromise = getPendingDelivery().catch(() => null);
  for (const promise of [overviewPromise, routesPromise, pendingPromise]) promise.catch(() => {});

  const [params, language, logistics, warehouseSummary, fleetExpenses] = await Promise.all([
    searchParams,
    getLanguage(),
    getLogisticsOverview(),
    getWarehouseSummary(),
    getFleetExpenseSummary("group"),
  ]);
  const translate = translator(language);
  const tab = TABS.find(([k]) => k === params.tab)?.[0] ?? "overview";

  const { kpis, fleet, shipments, warehouses, customs } = logistics;
  const fleetVal = kpis?.fleetCount ?? (fleet.length ? fleet.length : null);
  const onRouteVal = kpis?.onRouteCount ?? (fleet.length ? fleet.filter((v) => v.status.toLowerCase() === "on route").length : null);

  const hasFmcgStock = warehouseSummary.locations.length > 0;
  const totalStockValue = sum(warehouseSummary.locations.map((l) => l.stockValue));
  const totalExpiry90d = sum(warehouseSummary.locations.map((l) => l.expiringCost90d));
  const expiryLocationsCount = warehouseSummary.locations.filter((l) => l.expiringCost90d > 0).length;
  const hasExpiry = expiryLocationsCount > 0;

  const topLocations = warehouseSummary.locations.slice(0, TOP_ROWS);
  const otherLocations = warehouseSummary.locations.slice(TOP_ROWS);
  const sumOther = (pick: (loc: (typeof otherLocations)[number]) => number) =>
    otherLocations.reduce((total, loc) => total + pick(loc), 0);

  const topDivisions = fleetExpenses ? fleetExpenses.byDivision.slice(0, TOP_ROWS) : [];
  const otherDivisions = fleetExpenses ? fleetExpenses.byDivision.slice(TOP_ROWS) : [];
  const sumOtherDiv = (pick: (d: (typeof otherDivisions)[number]) => number) =>
    otherDivisions.reduce((total, d) => total + pick(d), 0);
  const fleetPeriod = fleetExpenses
    ? `${MONTHS[fleetExpenses.months[0] - 1]}–${MONTHS[fleetExpenses.months[fleetExpenses.months.length - 1] - 1]} ${fleetExpenses.year}`
    : "";

  const maxStock = Math.max(1, ...warehouseSummary.locations.map((l) => l.stockValue));

  const riskChip = (exp: number, val: number) => {
    if (exp <= 0 || val <= 0) return <span style={{ color: "var(--muted)" }}>—</span>;
    const r = (exp / val) * 100;
    const cls = r >= 2.5 ? "bad" : r >= 1.5 ? "warn" : "good";
    return <span className={`chip ${cls} plain num`}>{fmt(r, 1)}%</span>;
  };

  return (
    <>
      {/* Executive Toolbar */}
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <nav className="tabs" aria-label={translate("Logistics views")}>
            {TABS.map(([k, label]) => (
              <Link
                key={k}
                href={`/logistics?tab=${k}`}
                aria-pressed={tab === k}
                style={{ textDecoration: "none" }}
              >
                {translate(label)}
              </Link>
            ))}
          </nav>
        </div>

        <div className="bank-toolbar-right">
          <Link href="/logistics/fleet-expenses" className="btn" style={{ textDecoration: "none" }}>
            {translate("Fleet expenses →")}
          </Link>
          <Link href="/logistics/profitability" className="btn primary" style={{ textDecoration: "none" }}>
            {translate("Profitability →")}
          </Link>
        </div>
      </div>

      {/* Operations KPI Ribbon */}
      <div className="kpis">
        <Suspense fallback={null}>
          <PendingDeliveryKpi pendingPromise={pendingPromise} language={language} />
        </Suspense>
        {hasFmcgStock && (
          <Kpi
            label={translate("FMCG stock value")}
            value={money(totalStockValue)}
            unit="QAR"
            delta={hasExpiry ? `${money(totalExpiry90d)} ${translate("expiring ≤90d")}` : `${warehouseSummary.locations.length} ${translate("locations")}`}
            up={hasExpiry ? totalExpiry90d / (totalStockValue || 1) < 0.02 : undefined}
            href="/logistics?tab=warehouse"
          />
        )}
        {fleetVal !== null && (
          <Kpi
            label={onRouteVal !== null ? translate("Fleet on route") : translate("Fleet")}
            value={onRouteVal !== null ? `${fmt(onRouteVal)} / ${fmt(fleetVal)}` : fmt(fleetVal)}
            delta={onRouteVal !== null && fleetVal > 0 ? `${fmt((onRouteVal / fleetVal) * 100, 0)}% ${translate("active")}` : undefined}
            up={onRouteVal !== null && fleetVal > 0 ? onRouteVal / fleetVal >= 0.8 : undefined}
            href="/logistics?tab=warehouse"
          />
        )}
        {fleetExpenses && (
          <Kpi
            label={translate("Fleet expenses")}
            value={money(fleetExpenses.totals.total)}
            unit="QAR"
            delta={`${fmt(fleetExpenses.vehicles)} ${translate("vehicles")} · ${fleetPeriod}`}
            href="/logistics/fleet-expenses"
          />
        )}
        <Suspense fallback={<><KpiSkeleton /><KpiSkeleton /></>}>
          <RouteKpis
            overviewPromise={overviewPromise}
            routesPromise={routesPromise}
            manualOutlets={kpis?.outletsReached ?? null}
            language={language}
          />
        </Suspense>
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="grid">
          {hasFmcgStock && (
            <Panel
              span={fleetExpenses ? 7 : 12}
              title={translate("Warehouse stock & 90-day expiry")}
              src={warehouseSummary.latestAsOf ? `${translate("As of")} ${warehouseSummary.latestAsOf}` : "QAR"}
            >
              <div style={{ display: "grid", gap: 6 }}>
                {warehouseSummary.locations.slice(0, 6).map((loc) => {
                  const barW = Math.max(2, (loc.stockValue / maxStock) * 100);
                  const riskPct = loc.stockValue > 0 ? (loc.expiringCost90d / loc.stockValue) * 100 : 0;
                  return (
                    <Link key={loc.location} href="/logistics?tab=warehouse" className="bank-util-row">
                      <div className="bank-util-head">
                        <span style={{ fontWeight: 600, color: "var(--ink)" }}>{loc.location}</span>
                        <span className="num" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <span>{money(loc.stockValue)} QAR</span>
                          {loc.expiringCost90d > 0 && (
                            <span className={`chip ${riskPct >= 2.5 ? "bad" : "warn"} plain num`}>
                              {money(loc.expiringCost90d)} {translate("exp")}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="bank-util-track">
                        <div className="bank-util-fill" style={{ width: `${Math.min(100, barW)}%` }} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </Panel>
          )}

          {fleetExpenses && (
            <Panel
              span={hasFmcgStock ? 5 : 12}
              title={translate("Fleet cost by division")}
              src={fleetPeriod}
            >
              <div className="bank-mix-list">
                {fleetExpenses.byDivision.slice(0, 5).map((d) => {
                  const shareVal = fleetExpenses.totals.total > 0 ? (d.total / fleetExpenses.totals.total) * 100 : 0;
                  return (
                    <div key={d.division} className="bank-mix-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {d.division}
                        </div>
                        <div className="num" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          {fmt(d.vehicles)} {translate("vehicles")} · {fmt(shareVal, 1)}%
                        </div>
                      </div>
                      <div className="num" style={{ fontWeight: 600, color: "var(--ink)", whiteSpace: "nowrap" }}>
                        {money(d.total)} QAR
                      </div>
                    </div>
                  );
                })}
              </div>

              <Link
                href="/logistics/fleet-expenses"
                className="bank-contingent"
                style={{ textDecoration: "none", color: "inherit" }}
              >
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                    {translate("Total fleet operating cost")}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                    {fleetExpenses.vehicles > 0
                      ? `${money(fleetExpenses.totals.total / fleetExpenses.vehicles)} / ${translate("vehicle avg")}`
                      : fleetPeriod}
                  </div>
                </div>
                <div className="num" style={{ fontWeight: 700, color: "var(--cyan)", whiteSpace: "nowrap" }}>
                  {money(fleetExpenses.totals.total)} QAR ›
                </div>
              </Link>
            </Panel>
          )}

          <Suspense fallback={null}>
            <PendingDeliveryPanels pendingPromise={pendingPromise} language={language} />
          </Suspense>
        </div>
      )}

      {/* TAB 2: DELIVERY & ROUTES */}
      {tab === "delivery" && (
        <div className="grid">
          <Suspense fallback={<><PanelSkeleton span={6} height={240} /><PanelSkeleton span={6} height={240} /></>}>
            <RoutesAndDriversPanels
              overviewPromise={overviewPromise}
              routesPromise={routesPromise}
              language={language}
            />
          </Suspense>

          <Suspense fallback={null}>
            <PendingDeliveryPanels pendingPromise={pendingPromise} language={language} />
          </Suspense>

          {shipments.length > 0 && (
            <Panel span={12} title={translate("Shipments")}>
              <div className="tw">
                <table className="sticky-col">
                  <thead>
                    <tr>
                      <th>{translate("ID")}</th>
                      <th>{translate("To")}</th>
                      <th>{translate("Temperature")}</th>
                      <th>{translate("Vehicle")}</th>
                      <th>{translate("ETA")}</th>
                      <th>{translate("Status")}</th>
                    </tr>
                  </thead>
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
                </table>
              </div>
            </Panel>
          )}

          {customs.length > 0 && (
            <Panel span={12} title={translate("Customs clearance")}>
              <div className="tw">
                <table>
                  <thead>
                    <tr>
                      <th>{translate("Bill of lading")}</th>
                      <th>{translate("Customer")}</th>
                      <th>{translate("Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customs.map((c) => (
                      <tr key={c.id}>
                        <td className="mono">
                          {c.bolNo}
                          {c.port || c.eta ? (
                            <small style={{ display: "block", color: "var(--muted)" }}>
                              {[c.port, c.eta].filter(Boolean).join(" · ")}
                            </small>
                          ) : null}
                        </td>
                        <td>{c.customer}</td>
                        <td>
                          <span className={`chip ${c.status === "Cleared" ? "good" : c.status === "Held" ? "bad" : "warn"}`}>
                            {translate(c.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* TAB 3: WAREHOUSE & FLEET */}
      {tab === "warehouse" && (
        <div className="grid">
          {(hasFmcgStock || warehouses.length > 0) && (
            <Panel
              span={12}
              title={translate("Warehouses")}
              src={hasFmcgStock && warehouseSummary.latestAsOf ? `${translate("FMCG stock")} · ${translate("As of")} ${warehouseSummary.latestAsOf}` : undefined}
            >
              {hasFmcgStock && (
                <div className="tw compact">
                  <table>
                    <thead>
                      <tr>
                        <th>{translate("Location")}</th>
                        <th className="n">{translate("SKUs")}</th>
                        <th className="n">{translate("Balance qty")}</th>
                        <th className="n">{translate("Allocated qty")}</th>
                        <th className="n">{translate("Value (QAR)")}</th>
                        {hasExpiry && <th className="n">{translate("Expiring ≤90d")}</th>}
                        {hasExpiry && <th className="n">{translate("Risk %")}</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {topLocations.map((loc) => (
                        <tr key={loc.location}>
                          <td style={{ fontWeight: 600, color: "var(--ink)" }}>{loc.location}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{fmt(loc.itemCount)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{fmt(loc.qtyBalance)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{fmt(loc.qtyAllocated)}</td>
                          <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{money(loc.stockValue)}</td>
                          {hasExpiry && (
                            <td className={`n num${loc.expiringCost90d > 0 ? " down" : ""}`}>
                              {loc.expiringCost90d > 0 ? money(loc.expiringCost90d) : "—"}
                            </td>
                          )}
                          {hasExpiry && <td className="n">{riskChip(loc.expiringCost90d, loc.stockValue)}</td>}
                        </tr>
                      ))}
                      {otherLocations.length > 0 && (
                        <tr>
                          <td>{translate("Other")} ({otherLocations.length} {translate("locations")})</td>
                          <td className="n num">{fmt(sumOther((loc) => loc.itemCount))}</td>
                          <td className="n num">{fmt(sumOther((loc) => loc.qtyBalance))}</td>
                          <td className="n num">{fmt(sumOther((loc) => loc.qtyAllocated))}</td>
                          <td className="n num">{money(sumOther((loc) => loc.stockValue))}</td>
                          {hasExpiry && (
                            <td className="n num">
                              {sumOther((loc) => loc.expiringCost90d) > 0 ? money(sumOther((loc) => loc.expiringCost90d)) : "—"}
                            </td>
                          )}
                          {hasExpiry && (
                            <td className="n">{riskChip(sumOther((loc) => loc.expiringCost90d), sumOther((loc) => loc.stockValue))}</td>
                          )}
                        </tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>{translate("Total")} ({warehouseSummary.locations.length})</td>
                        <td className="n num">{fmt(sum(warehouseSummary.locations.map((l) => l.itemCount)))}</td>
                        <td className="n num">{fmt(sum(warehouseSummary.locations.map((l) => l.qtyBalance)))}</td>
                        <td className="n num">{fmt(sum(warehouseSummary.locations.map((l) => l.qtyAllocated)))}</td>
                        <td className="n num">{money(totalStockValue)}</td>
                        {hasExpiry && <td className="n num">{money(totalExpiry90d)}</td>}
                        {hasExpiry && <td className="n">{riskChip(totalExpiry90d, totalStockValue)}</td>}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {warehouses.length > 0 && (
                <div className="tw" style={hasFmcgStock ? { marginTop: 14 } : undefined}>
                  <table>
                    <thead>
                      <tr>
                        <th>{translate("Warehouse")}</th>
                        <th>{translate("Zone")}</th>
                        <th className="n">{translate("Pallets")}</th>
                        <th>{translate("Status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {warehouses.map((w) => (
                        <tr key={w.id}>
                          <td>
                            {w.name}
                            {w.location ? <small style={{ display: "block", color: "var(--muted)" }}>{w.location}</small> : null}
                          </td>
                          <td>{w.temperatureZone}</td>
                          <td className="n num">{fmt(w.occupiedPallets)} / {fmt(w.capacityPallets)}</td>
                          <td><span className={`chip ${w.status === "Operational" ? "good" : "warn"}`}>{translate(w.status)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {fleetExpenses && (
            <>
              <Panel
                span={6}
                title={translate("Fleet expenses by division")}
                src={`${fleetPeriod} · ${fmt(fleetExpenses.vehicles)} ${translate("vehicles")}`}
              >
                <div className="tw compact">
                  <table>
                    <thead>
                      <tr>
                        <th>{translate("Division")}</th>
                        <th className="n">{translate("Vehicles")}</th>
                        <th className="n">{translate("Fuel")}</th>
                        <th className="n">{translate("Maint. & AMC")}</th>
                        <th className="n">{translate("Total (QAR)")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topDivisions.map((d) => (
                        <tr key={d.division}>
                          <td style={{ fontWeight: 500, color: "var(--ink)" }}>{d.division}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{fmt(d.vehicles)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{money(d.fuel)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{money(d.maintenance + d.amc)}</td>
                          <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{money(d.total)}</td>
                        </tr>
                      ))}
                      {otherDivisions.length > 0 && (
                        <tr>
                          <td>{translate("Other")} ({otherDivisions.length})</td>
                          <td className="n num">{fmt(sumOtherDiv((d) => d.vehicles))}</td>
                          <td className="n num">{money(sumOtherDiv((d) => d.fuel))}</td>
                          <td className="n num">{money(sumOtherDiv((d) => d.maintenance + d.amc))}</td>
                          <td className="n num">{money(sumOtherDiv((d) => d.total))}</td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>{translate("Total")}</td>
                        <td className="n num">{fmt(fleetExpenses.vehicles)}</td>
                        <td className="n num">{money(fleetExpenses.totals.fuel)}</td>
                        <td className="n num">{money(fleetExpenses.totals.maintenance + fleetExpenses.totals.amc)}</td>
                        <td className="n num">{money(fleetExpenses.totals.total)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Panel>

              <Panel
                span={6}
                title={translate("Fleet expenses by month")}
                src={`${fleetExpenses.year} · ${money(fleetExpenses.totals.total)} QAR`}
              >
                <div className="tw compact">
                  <table>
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
                          <td style={{ fontWeight: 500, color: "var(--ink)" }}>{MONTHS[m.month - 1]}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{money(m.fuel)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{money(m.maintenance)}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{m.amc > 0 ? money(m.amc) : "—"}</td>
                          <td className="n num" style={{ color: "var(--muted)" }}>{m.insurance > 0 ? money(m.insurance) : "—"}</td>
                          <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{money(m.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>{translate("Total")}</td>
                        <td className="n num">{money(fleetExpenses.totals.fuel)}</td>
                        <td className="n num">{money(fleetExpenses.totals.maintenance)}</td>
                        <td className="n num">{fleetExpenses.totals.amc > 0 ? money(fleetExpenses.totals.amc) : "—"}</td>
                        <td className="n num">{fleetExpenses.totals.insurance > 0 ? money(fleetExpenses.totals.insurance) : "—"}</td>
                        <td className="n num">{money(fleetExpenses.totals.total)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Panel>
            </>
          )}

          {fleet.length > 0 && (
            <Panel span={12} title={translate("Fleet")}>
              <div className="tw">
                <table>
                  <thead>
                    <tr>
                      <th>{translate("Vehicle")}</th>
                      <th>{translate("Driver")}</th>
                      <th>{translate("Route")}</th>
                      <th>{translate("Temp")}</th>
                      <th>{translate("Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fleet.map((v) => (
                      <tr key={v.id}>
                        <td className="mono">
                          {v.vehicleNo}
                          {v.vehicleType ? <small style={{ display: "block", color: "var(--muted)" }}>{v.vehicleType}</small> : null}
                        </td>
                        <td>{v.driverName || "—"}</td>
                        <td>{v.route || "—"}</td>
                        <td>{v.temperatureMode}</td>
                        <td>
                          <span className={`chip ${v.status === "On route" ? "good" : v.status === "Maintenance" ? "warn" : "plain"}`}>
                            {translate(v.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      )}
    </>
  );
}
