import { fmt, MONTHS, money } from "@/lib/format";
import { listTenancies, summarizeTenancy } from "@/lib/tenancy";
import { Panel } from "@/components/ui";
import { TenancyUnitsTable, type TenancyUnitRow } from "@/components/tenancy-units-table";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";

/** Occupied, empty, and upcoming-empty units per residential building, worked out from the uploaded occupancy workbook as of today. */
export async function TenancyPanels() {
  const translate = translator(await getLanguage());
  const all = await listTenancies().catch(() => []);
  if (!all.length) {
    return (
      <Panel span={12} title={translate("Occupancy & leases")}>
        <p className="empty">{translate("No tenancy occupancy workbook uploaded yet.")}</p>
      </Panel>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const buildings = [...Map.groupBy(all, (r) => r.companyId)]
    .map(([, rows]) => ({
      companyId: rows[0].companyId,
      name: rows[0].company,
      summary: summarizeTenancy(rows, today),
    }))
    .sort((a, b) => b.summary.total - a.summary.total);

  const within = (s: (typeof buildings)[number]["summary"], days: number) =>
    s.ending.filter((r) => r.daysLeft <= days).length;
  const total = (pick: (s: (typeof buildings)[number]["summary"]) => number) =>
    buildings.reduce((n, b) => n + pick(b.summary), 0);

  const occChip = (occupied: number, units: number) => {
    if (!units) return <span style={{ color: "var(--muted)" }}>—</span>;
    const p = (occupied / units) * 100;
    const cls = p >= 94 ? "good" : p >= 85 ? "warn" : "bad";
    return <span className={`chip ${cls} plain num`}>{fmt(p, 1)}%</span>;
  };

  const attention: (TenancyUnitRow & { order: number })[] = buildings
    .flatMap((b) => [
      ...b.summary.vacantUnits.map((r, i) => ({
        key: `${b.companyId}|vac|${r.unit}|${i}`,
        building: b.name,
        unit: r.unit,
        kind: "empty" as const,
        status:
          r.contractStart && b.summary.preLet.includes(r)
            ? `${translate("Empty, new contract from")} ${r.contractStart}`
            : translate("Empty"),
        tenant: "",
        end: "",
        rent: r.rent,
        order: -1,
      })),
      ...b.summary.ended.map((r, i) => ({
        key: `${b.companyId}|end|${r.unit}|${i}`,
        building: b.name,
        unit: r.unit,
        kind: "ended" as const,
        status: translate("Contract ended"),
        tenant: r.tenant ?? "",
        end: r.contractEnd ?? "",
        rent: r.rent,
        order: -0.5,
      })),
      ...b.summary.ending
        .filter((r) => r.daysLeft <= 60)
        .map((r, i) => ({
          key: `${b.companyId}|soon|${r.unit}|${i}`,
          building: b.name,
          unit: r.unit,
          kind: "ending" as const,
          status: `${translate("Ends in")} ${r.daysLeft} ${translate("days")}`,
          tenant: r.tenant ?? "",
          end: r.contractEnd ?? "",
          rent: r.rent,
          order: r.daysLeft,
        })),
    ])
    .sort((a, b) => a.order - b.order || a.building.localeCompare(b.building));

  const year = today.slice(0, 4);
  const endingByMonth = MONTHS.map((month, i) => {
    const rows = all.filter((r) => r.tenant && r.contractEnd?.startsWith(`${year}-${String(i + 1).padStart(2, "0")}`));
    return { month, contracts: rows.length, rent: rows.reduce((n, r) => n + (r.rent ?? 0), 0) };
  });
  const maxExpiryRent = Math.max(1, ...endingByMonth.map((m) => m.rent));
  const totalExpiryContracts = endingByMonth.reduce((n, m) => n + m.contracts, 0);
  const totalExpiryRent = endingByMonth.reduce((n, m) => n + m.rent, 0);

  return (
    <>
      <Panel span={7} title={translate("Occupancy by building")} src={`${translate("Units")} · ${translate("As of")} ${today}`}>
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th>{translate("Building")}</th>
                <th className="n">{translate("Units")}</th>
                <th className="n">{translate("Occupied")}</th>
                <th className="n">{translate("Occupancy")}</th>
                <th className="n">{translate("Empty")}</th>
                <th className="n">≤30d</th>
                <th className="n">≤60d</th>
                <th className="n">≤90d</th>
              </tr>
            </thead>
            <tbody>
              {buildings.map(({ name, summary: s }) => (
                <tr key={name}>
                  <td style={{ fontWeight: 600, color: "var(--ink)" }}>{name}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{s.total}</td>
                  <td className="n num">{s.occupied}</td>
                  <td className="n">{occChip(s.occupied, s.total)}</td>
                  <td className={`n num${s.vacant >= 5 ? " down" : ""}`} style={{ fontWeight: s.vacant > 0 ? 600 : 400 }}>
                    {s.vacant}
                  </td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{within(s, 30)}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{within(s, 60)}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>{within(s, 90)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>{translate("Total")}</td>
                <td className="n num">{total((s) => s.total)}</td>
                <td className="n num">{total((s) => s.occupied)}</td>
                <td className="n">{occChip(total((s) => s.occupied), total((s) => s.total))}</td>
                <td className="n num down">{total((s) => s.vacant)}</td>
                <td className="n num">{total((s) => within(s, 30))}</td>
                <td className="n num">{total((s) => within(s, 60))}</td>
                <td className="n num">{total((s) => within(s, 90))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <Panel
        span={5}
        title={`${translate("Contracts ending by month")} · ${year}`}
        src={`${totalExpiryContracts} ${translate("leases")} · ${money(totalExpiryRent)} QAR/mo`}
      >
        <div style={{ display: "grid", gap: 6 }}>
          {endingByMonth
            .filter((m) => m.contracts > 0)
            .map((m) => (
              <div key={m.month} className="bank-util-row" style={{ padding: "2px 0" }}>
                <div className="bank-util-head">
                  <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                    {m.month}{" "}
                    <span style={{ color: "var(--muted)", fontWeight: 400, fontSize: 11.5 }}>
                      ({m.contracts} {translate("leases")})
                    </span>
                  </span>
                  <span className="num" style={{ fontWeight: 600 }}>{fmt(m.rent)} QAR</span>
                </div>
                <div className="bank-util-track">
                  <div
                    className="bank-util-fill warn"
                    style={{ width: `${Math.max(3, (m.rent / maxExpiryRent) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          {totalExpiryContracts === 0 && (
            <p className="empty">{translate("No contracts ending in")} {year}.</p>
          )}
        </div>
      </Panel>

      {attention.length > 0 && (
        <Panel
          span={12}
          title={translate("Empty and upcoming-empty units")}
          src={translate("Empty now, contract ended, and ending within 60 days")}
        >
          <TenancyUnitsTable
            rows={attention}
            text={{
              all: translate("All units"),
              emptyNow: translate("Empty now"),
              ended: translate("Contract ended"),
              endingSoon: translate("Ending ≤ 60d"),
              searchPlaceholder: translate("Search building, unit, tenant..."),
              buildingUnit: translate("Building & unit"),
              status: translate("Status"),
              tenant: translate("Tenant"),
              contractEnd: translate("Contract end"),
              rentMonth: translate("Rent / month (QAR)"),
              totalRisk: translate("Monthly rent at risk"),
              showRemaining: translate("Show remaining"),
              noMatches: translate("No units match this filter"),
            }}
          />
        </Panel>
      )}
    </>
  );
}
