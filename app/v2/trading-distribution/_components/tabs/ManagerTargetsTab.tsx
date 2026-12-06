"use client";

import { MONTH_NAMES, formatDmy, formatNumber } from "../../_lib/format";
import type { ManagerTargetsData } from "../../_lib/types";
import { DataTable } from "../DataTable";
import { KpiGrid } from "../KpiGrid";

const percent = (value: number | null) => (value === null ? "–" : `${value.toFixed(1)}%`);
const orDash = (value: number | null) => (value === null ? "–" : formatNumber(value));

export function ManagerTargetsTab({ data }: { data: ManagerTargetsData }) {
  const { rows, workingDays, daysGone, daysLeft, throughDate } = data.tracking;
  const monthTitle = `${MONTH_NAMES[Number(data.period.slice(5, 7)) - 1]} ${data.period.slice(0, 4)}`;
  const target = rows.reduce((total, row) => total + row.target, 0);
  const sales = rows.reduce((total, row) => total + row.sales, 0);
  const targetedSales = rows.filter((row) => row.target > 0).reduce((total, row) => total + row.sales, 0);

  return (
    <div>
      <div className="note">
        <b>Manager targets · {monthTitle}</b>: QAR. Sales through {formatDmy(throughDate) || "–"}; {daysGone} of {workingDays} working days gone, {daysLeft} left (Fridays off).
        Daily balance required = balance ÷ working days left. Projected % = current daily pace over the full month.
      </div>

      <KpiGrid
        items={[
          { label: "Target", value: formatNumber(target) },
          { label: "Sales", value: formatNumber(sales), sub: "all managers, incl. those without a target" },
          { label: "Achieved %", value: target ? percent((targetedSales / target) * 100) : "–", sub: "sales of managers with a target" },
          { label: "Balance", value: formatNumber(Math.max(target - targetedSales, 0)), sub: `${daysLeft} working days left` },
        ]}
      />

      <div className="card">
        <h3>Manager targets · {monthTitle}</h3>
        <DataTable
          columns={(n) => [
            { header: "Manager", left: true, value: (row) => row.manager },
            n("Target", (row) => row.target, (value) => (value ? formatNumber(value) : "–")),
            n("Sales", (row) => row.sales),
            n("%", (row) => row.achievedPct ?? Number.NaN, (_, row) => percent(row.achievedPct)),
            n("Balance", (row) => (row.target ? row.balance : Number.NaN), (_, row) => (row.target ? formatNumber(row.balance) : "–")),
            n("Daily balance required", (row) => row.dailyRequired ?? Number.NaN, (_, row) => orDash(row.dailyRequired)),
            n("Projected %", (row) => row.projectedPct ?? Number.NaN, (_, row) => percent(row.projectedPct)),
          ]}
          rows={rows}
          rowKey={(row) => row.manager}
          searchable={false}
          defaultSortCol={1}
        />
      </div>
    </div>
  );
}
