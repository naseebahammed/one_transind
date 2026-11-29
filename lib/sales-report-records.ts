import { numbering } from "@/lib/db";
import type { BrandReport, ManagerReport, TrackingReport } from "@/lib/sales-reports";

// Each save replaces the whole month it carries, in one transaction, so loading a report again never double-counts.
export const saveBrandWise = (report: BrandReport) =>
  numbering(async (c) => {
    await c.query("DELETE FROM app.brand_sales WHERE period = $1::date", [report.period]);
    await c.query(
      `INSERT INTO app.brand_sales(period, brand, sales, budget_to_date, budget, last_year_to_date, last_year, total_days, completed_days)
       SELECT $1::date, brand, sales, budget_to_date, budget, last_year_to_date, last_year, $2::int, $3::int
       FROM unnest($4::text[], $5::numeric[], $6::numeric[], $7::numeric[], $8::numeric[], $9::numeric[]) AS t(brand, sales, budget_to_date, budget, last_year_to_date, last_year)`,
      [report.period, report.totalDays, report.completedDays, report.rows.map((r) => r.brand), report.rows.map((r) => r.sales), report.rows.map((r) => r.budgetToDate), report.rows.map((r) => r.budget), report.rows.map((r) => r.lastYearToDate), report.rows.map((r) => r.lastYear)],
    );
    return report.rows.length;
  });

export const saveManagerReport = (report: ManagerReport) =>
  numbering(async (c) => {
    await c.query("DELETE FROM app.manager_sales WHERE period = $1::date", [report.period]);
    await c.query("DELETE FROM app.manager_daily WHERE period = $1::date", [report.period]);
    await c.query(
      `INSERT INTO app.manager_sales(period, manager, budget, target_to_date, sales)
       SELECT $1::date, * FROM unnest($2::text[], $3::numeric[], $4::numeric[], $5::numeric[])`,
      [report.period, report.rows.map((r) => r.manager), report.rows.map((r) => r.budget), report.rows.map((r) => r.targetToDate), report.rows.map((r) => r.sales)],
    );
    await c.query(
      `INSERT INTO app.manager_daily(period, manager, day, sales)
       SELECT $1::date, * FROM unnest($2::text[], $3::date[], $4::numeric[])`,
      [report.period, report.daily.map((d) => d.manager), report.daily.map((d) => d.day), report.daily.map((d) => d.sales)],
    );
    return report.rows.length + report.daily.length;
  });

export const saveManagerTracking = (report: TrackingReport) =>
  numbering(async (c) => {
    await c.query("DELETE FROM app.manager_tracking WHERE period = $1::date", [report.period]);
    await c.query(
      `INSERT INTO app.manager_tracking(period, manager, budget, target_to_date, achievement, balance, daily_required, till_yesterday, yesterday, total_days, time_gone)
       SELECT $1::date, manager, budget, target_to_date, achievement, balance, daily_required, till_yesterday, yesterday, $2::int, $3::int
       FROM unnest($4::text[], $5::numeric[], $6::numeric[], $7::numeric[], $8::numeric[], $9::numeric[], $10::numeric[], $11::numeric[]) AS t(manager, budget, target_to_date, achievement, balance, daily_required, till_yesterday, yesterday)`,
      [report.period, report.totalDays, report.timeGone, report.rows.map((r) => r.manager), report.rows.map((r) => r.budget), report.rows.map((r) => r.targetToDate), report.rows.map((r) => r.achievement), report.rows.map((r) => r.balance), report.rows.map((r) => r.dailyRequired), report.rows.map((r) => r.tillYesterday), report.rows.map((r) => r.yesterday)],
    );
    return report.rows.length;
  });
