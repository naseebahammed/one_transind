"use client";
import { useState } from "react";
import { fmt, MONTHS, money } from "@/lib/format";

export function PnlMonthlyChart({
  year,
  revenue,
  totalCost,
  net,
}: {
  year: number;
  revenue: number[];
  totalCost: number[];
  net: number[];
}) {
  const lastActive = Math.max(
    0,
    ...revenue.map((v, i) => (v !== 0 || totalCost[i] !== 0 ? i : 0)),
  );
  const [hover, setHover] = useState<number>(lastActive);

  const absCost = totalCost.map((v) => Math.abs(v));
  const margins = MONTHS.map((_, i) => (revenue[i] > 0 ? (net[i] / revenue[i]) * 100 : null));
  const validMargins = margins.filter((m): m is number => m !== null);

  const W = 660;
  const H = 230;
  const pl = 52;
  const pr = 16;
  const pt = 18;
  const pb = 28;
  const iw = W - pl - pr;
  const ih = H - pt - pb;

  const maxBar = Math.max(1, ...revenue, ...absCost) * 1.12;
  const minM = Math.min(0, ...(validMargins.length ? validMargins : [0])) - 5;
  const maxM = Math.max(12, ...(validMargins.length ? validMargins : [12])) + 6;

  const yBar = (v: number) => pt + ih - (v / maxBar) * ih;
  const yMargin = (m: number) => pt + ih - ((m - minM) / (maxM - minM || 1)) * ih;
  const slot = iw / 12;

  const linePts = margins
    .map((m, i) => (m === null ? null : { x: pl + i * slot + slot / 2, y: yMargin(m), m, i }))
    .filter((p): p is { x: number; y: number; m: number; i: number } => p !== null);

  const linePath = linePts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const active = hover;
  const activeMargin = margins[active];

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="legend">
        <span><i style={{ background: "var(--chart-1)", height: 8, width: 10, borderRadius: 2 }} /> Revenue</span>
        <span><i style={{ background: "rgba(147,160,198,.42)", height: 8, width: 10, borderRadius: 2 }} /> Cost</span>
        <span><i style={{ background: "var(--good)" }} /> Net margin %</span>
      </div>

      <div className="tw">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: "100%", minWidth: 480, height: "auto", display: "block", direction: "ltr" }}
          role="img"
          aria-label={`Monthly revenue, cost, and net margin for ${year}`}
        >
          {[0, 0.5, 1].map((t) => {
            const val = maxBar * t;
            const yy = yBar(val);
            return (
              <g key={t}>
                <line x1={pl} x2={W - pr} y1={yy} y2={yy} stroke="var(--line)" strokeDasharray="3 3" />
                <text x={pl - 8} y={yy + 4} textAnchor="end" style={{ fill: "var(--muted)" }}>
                  {money(val)}
                </text>
              </g>
            );
          })}

          {MONTHS.map((m, i) => {
            const x0 = pl + i * slot;
            const bw = Math.max(7, (slot - 10) / 2);
            const rH = revenue[i] > 0 ? Math.max(2, pt + ih - yBar(revenue[i])) : 0;
            const cH = absCost[i] > 0 ? Math.max(2, pt + ih - yBar(absCost[i])) : 0;
            return (
              <g key={m} onMouseEnter={() => setHover(i)} style={{ cursor: "pointer" }}>
                {i === active && (
                  <rect x={x0 + 1} y={pt} width={slot - 2} height={ih} rx={4} fill="rgba(91,124,255,.10)" />
                )}
                {rH > 0 && (
                  <rect x={x0 + 3} y={yBar(revenue[i])} width={bw} height={rH} rx={3} fill="var(--chart-1)" fillOpacity={0.92} />
                )}
                {cH > 0 && (
                  <rect x={x0 + 3 + bw + 2} y={yBar(absCost[i])} width={bw} height={cH} rx={3} fill="rgba(147,160,198,.42)" />
                )}
                <text
                  x={x0 + slot / 2}
                  y={H - 8}
                  textAnchor="middle"
                  style={{ fill: i === active ? "var(--ink)" : "var(--muted)", fontFamily: "var(--f-body)" }}
                >
                  {m}
                </text>
              </g>
            );
          })}

          {linePts.length > 1 && (
            <path d={linePath} fill="none" stroke="var(--good)" strokeWidth={2} strokeLinejoin="round" />
          )}
          {linePts.map((p) => (
            <circle
              key={p.i}
              cx={p.x}
              cy={p.y}
              r={p.i === active ? 4.5 : 2.8}
              fill={p.m < 0 ? "var(--bad)" : "var(--good)"}
              stroke="var(--panel)"
              strokeWidth={1.5}
              onMouseEnter={() => setHover(p.i)}
              style={{ cursor: "pointer" }}
            />
          ))}
        </svg>
      </div>

      <div className="bank-contingent" style={{ marginTop: 0, flexWrap: "wrap", fontSize: 12.5 }}>
        <strong style={{ color: "var(--ink)" }}>{MONTHS[active]} {year}</strong>
        <span className="num">
          <span style={{ color: "var(--muted)" }}>Rev: </span>
          <strong style={{ color: "var(--ink)" }}>{money(revenue[active])} QAR</strong>
        </span>
        <span className="num">
          <span style={{ color: "var(--muted)" }}>Cost: </span>
          <span>{money(absCost[active])} QAR</span>
        </span>
        <span className="num">
          <span style={{ color: "var(--muted)" }}>Net: </span>
          <strong className={net[active] < 0 ? "down" : "up"}>{money(net[active])} QAR</strong>
        </span>
        <span className="num">
          <span style={{ color: "var(--muted)" }}>Margin: </span>
          <strong className={activeMargin !== null && activeMargin < 0 ? "down" : "up"}>
            {activeMargin !== null ? `${fmt(activeMargin, 1)}%` : "—"}
          </strong>
        </span>
      </div>
    </div>
  );
}
