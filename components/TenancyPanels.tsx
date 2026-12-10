import { fmt, MONTHS } from "@/lib/format";
import { listTenancies, summarizeTenancy } from "@/lib/tenancy";
import { Panel } from "@/components/ui";
import { translator } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";

/** Occupied, empty and upcoming-empty units per residential building, worked out from the uploaded occupancy workbook as of today. */
export async function TenancyPanels() {
  const translate = translator(await getLanguage());
  const all = await listTenancies().catch(() => []); // the table does not exist until the migration has run on this database
  if (!all.length) return null;
  const today = new Date().toISOString().slice(0, 10);
  const buildings = [...Map.groupBy(all, (r) => r.companyId)].map(([, rows]) => ({ name: rows[0].company, summary: summarizeTenancy(rows, today) }));
  const within = (s: (typeof buildings)[number]["summary"], days: number) => s.ending.filter((r) => r.daysLeft <= days).length;
  const total = (pick: (s: (typeof buildings)[number]["summary"]) => number) => buildings.reduce((n, b) => n + pick(b.summary), 0);
  const share = (occupied: number, units: number) => (units ? `${fmt((occupied / units) * 100, 1)}%` : "—");

  const attention = buildings.flatMap((b) => [
    ...b.summary.vacantUnits.map((r) => ({ building: b.name, unit: r.unit, status: r.contractStart && b.summary.preLet.includes(r) ? `${translate("Empty, new contract from")} ${r.contractStart}` : translate("Empty"), tenant: "", end: "", rent: r.rent, order: -1 })),
    ...b.summary.ended.map((r) => ({ building: b.name, unit: r.unit, status: translate("Contract ended"), tenant: r.tenant ?? "", end: r.contractEnd ?? "", rent: r.rent, order: -0.5 })),
    ...b.summary.ending.filter((r) => r.daysLeft <= 60).map((r) => ({ building: b.name, unit: r.unit, status: `${translate("Ends in")} ${r.daysLeft} ${translate("days")}`, tenant: r.tenant ?? "", end: r.contractEnd ?? "", rent: r.rent, order: r.daysLeft })),
  ]).sort((a, b) => a.order - b.order || a.building.localeCompare(b.building));

  // Rent of the contracts that end in each month of this year (rent is per month, so this is the monthly revenue that comes up for renewal).
  const year = today.slice(0, 4);
  const endingByMonth = MONTHS.map((month, i) => {
    const rows = all.filter((r) => r.tenant && r.contractEnd?.startsWith(`${year}-${String(i + 1).padStart(2, "0")}`));
    return { month, contracts: rows.length, rent: rows.reduce((n, r) => n + (r.rent ?? 0), 0) };
  });

  return (
    <>
      <Panel span={12} title={`${translate("Contracts ending by month")} - ${year}`} src={`${translate("Rent / month (QAR)")} · ${translate("As of")} ${today}`}>
        <div className="tw"><table className="cmp">
          <thead><tr><th>{translate("Month")}</th><th className="n">{translate("Contracts")}</th><th className="n">{translate("Rent / month (QAR)")}</th></tr></thead>
          <tbody>{endingByMonth.map((m) => <tr key={m.month}><td>{m.month}</td><td className="n num">{m.contracts || "—"}</td><td className="n num">{m.rent ? fmt(m.rent) : "—"}</td></tr>)}</tbody>
          <tfoot><tr><td>{translate("Total")}</td><td className="n num">{endingByMonth.reduce((n, m) => n + m.contracts, 0)}</td><td className="n num">{fmt(endingByMonth.reduce((n, m) => n + m.rent, 0))}</td></tr></tfoot>
        </table></div>
      </Panel>
      <Panel span={12} title={translate("Occupancy by building")} src={`${translate("Units")} · ${translate("As of")} ${today}`}>
        <div className="tw"><table className="cmp">
          <thead><tr><th>{translate("Building")}</th><th className="n">{translate("Units")}</th><th className="n">{translate("Occupied")}</th><th className="n">{translate("Occupancy")}</th><th className="n">{translate("Empty now")}</th><th className="n">{translate("Ending in 30 days")}</th><th className="n">{translate("in 60 days")}</th><th className="n">{translate("in 90 days")}</th></tr></thead>
          <tbody>{buildings.map(({ name, summary: s }) => (
            <tr key={name}><td>{name}</td><td className="n num">{s.total}</td><td className="n num">{s.occupied}</td><td className="n num">{share(s.occupied, s.total)}</td><td className="n num">{s.vacant}</td>
              <td className="n num">{within(s, 30)}</td><td className="n num">{within(s, 60)}</td><td className="n num">{within(s, 90)}</td></tr>
          ))}</tbody>
          <tfoot><tr><td>{translate("Total")}</td><td className="n num">{total((s) => s.total)}</td><td className="n num">{total((s) => s.occupied)}</td><td className="n num">{share(total((s) => s.occupied), total((s) => s.total))}</td><td className="n num">{total((s) => s.vacant)}</td>
            <td className="n num">{total((s) => within(s, 30))}</td><td className="n num">{total((s) => within(s, 60))}</td><td className="n num">{total((s) => within(s, 90))}</td></tr></tfoot>
        </table></div>
      </Panel>
      {!!attention.length && (
        <Panel span={12} title={translate("Empty and upcoming-empty units")} src={translate("Empty now, contract ended, and ending within 60 days")}>
          <input type="checkbox" id="tenancy-more" className="more-toggle" />
          <div className="tw"><table>
            <thead><tr><th>{translate("Building")}</th><th>{translate("Unit")}</th><th>{translate("Status")}</th><th className="mob-hide">{translate("Tenant")}</th><th className="mob-hide">{translate("Contract end")}</th><th className="n">{translate("Rent / month (QAR)")}</th></tr></thead>
            <tbody>{attention.map((r) => <tr key={`${r.building}|${r.unit}|${r.status}`} className={r.order === -1 ? undefined : "mob-hide"}><td>{r.building}</td><td>{r.unit}</td><td>{r.status}</td><td className="mob-hide">{r.tenant || "—"}</td><td className="mob-hide">{r.end || "—"}</td><td className="n num">{r.rent ? fmt(r.rent) : "—"}</td></tr>)}</tbody>
          </table></div>
          {attention.some((r) => r.order !== -1) && (
            <>
              <label htmlFor="tenancy-more" className="btn more-btn more-show">{translate("Show more")}</label>
              <label htmlFor="tenancy-more" className="btn more-btn more-reset">{translate("Reset")}</label>
            </>
          )}
        </Panel>
      )}
    </>
  );
}
