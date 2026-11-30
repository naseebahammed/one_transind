import { readWorkbook, sheetsFromWorkbook } from "@/lib/company-template";
import { numbering, q } from "@/lib/db";
import { parseFleetExpenses, type FleetExpenseReport, type FleetExpenseRow, type FleetExpenseScope } from "@/lib/fleet-expenses";

export type FleetExpenseRecord = FleetExpenseRow & { total: number };

export const saveFleetExpenses = (report: FleetExpenseReport) =>
  numbering(async (c) => {
    const scopeYears = [...new Set(report.rows.map((r) => `${r.scope}:${r.year}`))].map((k) => {
      const [scope, year] = k.split(":");
      return { scope, year: Number(year) };
    });
    for (const { scope, year } of scopeYears) {
      await c.query("DELETE FROM app.fleet_expenses WHERE scope = $1 AND year = $2", [scope, year]);
    }
    if (report.rows.length) {
      await c.query(
        `INSERT INTO app.fleet_expenses(scope, year, month, plate_no, vehicle_type, division, maintenance, amc, fuel, insurance, vehicle_legal)
         SELECT * FROM unnest($1::text[], $2::int[], $3::smallint[], $4::text[], $5::text[], $6::text[], $7::numeric[], $8::numeric[], $9::numeric[], $10::numeric[], $11::numeric[])`,
        [
          report.rows.map((r) => r.scope),
          report.rows.map((r) => r.year),
          report.rows.map((r) => r.month),
          report.rows.map((r) => r.plateNo),
          report.rows.map((r) => r.vehicleType),
          report.rows.map((r) => r.division),
          report.rows.map((r) => r.maintenance),
          report.rows.map((r) => r.amc),
          report.rows.map((r) => r.fuel),
          report.rows.map((r) => r.insurance),
          report.rows.map((r) => r.vehicleLegal),
        ],
      );
    }
    return report.rows.length;
  });

export async function loadFleetExpenseFile(file: Buffer): Promise<{ rows: number; ok: string }> {
  const sheets = sheetsFromWorkbook(await readWorkbook(file));
  const report = parseFleetExpenses(sheets);
  const rows = await saveFleetExpenses(report);
  const parts = report.scopes.map((s) => `${s.scope === "group" ? "Group" : "Trading"} ${s.year}: ${s.vehicles} vehicles, ${s.months} months (${Math.round(s.total).toLocaleString("en-US")} QAR)`);
  return { rows, ok: `Loaded ${parts.join("; ")}.` };
}

export async function listFleetExpenses(): Promise<FleetExpenseRecord[]> {
  return q<FleetExpenseRecord>(
    `SELECT scope, year, month, plate_no AS "plateNo", vehicle_type AS "vehicleType", division,
            maintenance::float8 AS maintenance, amc::float8 AS amc, fuel::float8 AS fuel,
            insurance::float8 AS insurance, vehicle_legal::float8 AS "vehicleLegal",
            (maintenance + amc + fuel + insurance + vehicle_legal)::float8 AS total
     FROM app.fleet_expenses
     ORDER BY year DESC, month ASC, plate_no ASC`,
  );
}

export async function getFleetExpenseSummary(scope: FleetExpenseScope = "group") {
  const rows = await q<FleetExpenseRecord>(
    `SELECT scope, year, month, plate_no AS "plateNo", vehicle_type AS "vehicleType", division,
            maintenance::float8 AS maintenance, amc::float8 AS amc, fuel::float8 AS fuel,
            insurance::float8 AS insurance, vehicle_legal::float8 AS "vehicleLegal",
            (maintenance + amc + fuel + insurance + vehicle_legal)::float8 AS total
     FROM app.fleet_expenses
     WHERE scope = $1
     ORDER BY year DESC, month ASC, plate_no ASC`,
    [scope],
  );
  if (!rows.length) return null;
  const year = rows[0].year;
  const yearRows = rows.filter((r) => r.year === year);
  const months = [...new Set(yearRows.map((r) => r.month))].sort((a, b) => a - b);
  const vehicles = new Set(yearRows.map((r) => r.plateNo)).size;
  const totals = yearRows.reduce(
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
  const byDivisionMap = new Map<string, { division: string; vehicles: Set<string>; maintenance: number; amc: number; fuel: number; insurance: number; vehicleLegal: number; total: number }>();
  for (const r of yearRows) {
    const div = r.division || "Unassigned";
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

  const byMonthMap = new Map<number, { month: number; maintenance: number; amc: number; fuel: number; insurance: number; vehicleLegal: number; total: number }>();
  for (const r of yearRows) {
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

  return { scope, year, months, vehicles, totals, byDivision, byMonth };
}
