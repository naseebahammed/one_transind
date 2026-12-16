"use client";

import { MONTH_NAMES, formatCompact, formatDmy, formatNumber } from "../../_lib/format";
import type { ManagerTargetsData } from "../../_lib/types";
import { DataTable } from "../DataTable";
import { KpiGrid } from "../KpiGrid";

const percent = (value: number | null) => (value === null ? "–" : `${value.toFixed(1)}%`);
const orDash = (value: number | null) => (value === null ? "–" : formatNumber(value));

function pctTag(value: number | null) {
  if (value === null || !Number.isFinite(value)) return <span style={{ color: "var(--mut)" }}>–</span>;
  const cls = value >= 100 ? "t-grn" : value >= 85 ? "t-amb" : "t-red";
  return <span className={`tag ${cls}`}>{value.toFixed(1)}%</span>;
}

export function ManagerTargetsTab({ data }: { data: ManagerTargetsData }) {
  const { rows, workingDays, daysGone, daysLeft, throughDate } = data.tracking;
  const monthTitle = `${MONTH_NAMES[Number(data.period.slice(5, 7)) - 1]} ${data.period.slice(0, 4)}`;
  const target = rows.reduce((total, row) => total + row.target, 0);
  const sales = rows.reduce((total, row) => total + row.sales, 0);
  const targetedRows = rows.filter((row) => row.target > 0);
  const targetedSales = targetedRows.reduce((total, row) => total + row.sales, 0);
  const overallAch = target > 0 ? (targetedSales / target) * 100 : null;
  const onPace = targetedRows.filter((row) => (row.projectedPct ?? 0) >= 100).length;

  return (
    <div>
      <div className="note">
        <b>Manager targets · {monthTitle}</b> (QAR). Sales through {formatDmy(throughDate) || "–"}; {daysGone} of {workingDays} working days gone, {daysLeft} left (Fridays off).
        Daily balance required = balance ÷ working days left. Projected % = current daily pace over the full month.
      </div>

      <KpiGrid
        items={[
          {
            label: "Total target",
            value: `${formatCompact(target)} QAR`,
            sub: `${targetedRows.length} managers with targets`,
          },
          {
            label: "Sales achieved",
            value: `${formatCompact(sales)} QAR`,
            sub: `${formatNumber(sales)} QAR (incl. non-targeted)`,
          },
          {
            label: "Overall achievement",
            value: percent(overallAch),
            sub: `${onPace} of ${targetedRows.length} projected on target`,
            tone: overallAch === null ? "" : overallAch >= 100 ? "pos" : overallAch >= 85 ? "warn" : "neg",
          },
          {
            label: "Remaining balance",
            value: `${formatCompact(Math.max(target - targetedSales, 0))} QAR`,
            sub: `${daysLeft} working days left`,
            tone: target - targetedSales <= 0 ? "pos" : "",
          },
        ]}
      />

      {targetedRows.length > 0 && (
        <div className="v2td-mgr-grid">
          {targetedRows
            .slice()
            .sort((a, b) => b.target - a.target)
            .map((row) => {
              const ach = row.achievedPct ?? 0;
              const proj = row.projectedPct ?? 0;
              const barColor = ach >= 100 || proj >= 100 ? "#1f9d55" : proj >= 85 ? "#e19a1a" : "#d64545";
              return (
                <div className="card" key={row.manager}>
                  <div className="v2td-card-head" style={{ marginBottom: 6 }}>
                    <h3>{row.manager}</h3>
                    {pctTag(row.achievedPct)}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <span>
                      Sales: <b>{formatCompact(row.sales)}</b>
                    </span>
                    <span style={{ color: "var(--mut)" }}>Target: {formatCompact(row.target)}</span>
                  </div>
                  <div className="v2td-prog-track">
                    <div
                      className="v2td-prog-fill"
                      style={{ width: `${Math.min(100, Math.max(0, ach))}%`, background: barColor }}
                    />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--mut)" }}>
                    <span>
                      Balance:{" "}
                      <b className={row.balance <= 0 ? "pos" : "neg"}>{formatCompact(row.balance)}</b>
                    </span>
                    <span>
                      Pace: <b>{percent(row.projectedPct)}</b>
                    </span>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      <div className="card">
        <h3>Manager targets breakdown · {monthTitle}</h3>
        <DataTable
          columns={(n) => [
            { header: "Manager", left: true, value: (row) => row.manager },
            n("Target", (row) => row.target, (value) => (value ? formatNumber(value) : "–")),
            n("Sales", (row) => row.sales),
            n("Achieved %", (row) => row.achievedPct ?? Number.NaN, (_, row) => pctTag(row.achievedPct)),
            n("Balance", (row) => (row.target ? row.balance : Number.NaN), (_, row) => (
              row.target ? (
                <span className={row.balance <= 0 ? "pos" : "neg"}>{formatNumber(row.balance)}</span>
              ) : (
                "–"
              )
            )),
            n("Daily balance required", (row) => row.dailyRequired ?? Number.NaN, (_, row) => orDash(row.dailyRequired)),
            n("Projected %", (row) => row.projectedPct ?? Number.NaN, (_, row) => pctTag(row.projectedPct)),
          ]}
          rows={rows}
          rowKey={(row) => row.manager}
          searchText={(row) => row.manager}
          defaultSortCol={1}
        />
      </div>
    </div>
  );
}
