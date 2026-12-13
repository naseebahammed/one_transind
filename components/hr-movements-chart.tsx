"use client";
import { useId, useState } from "react";
import { fmt, MONTHS } from "@/lib/format";

export function HrMovementsChart({
  year,
  joiners,
  leavers,
}: {
  year: number;
  joiners: number[];
  leavers: number[];
}) {
  const gradId = `hrg-${useId().replace(/:/g, "")}`;
  const lastActive = Math.max(
    0,
    ...MONTHS.map((_, i) => (joiners[i] > 0 || leavers[i] > 0 ? i : 0)),
  );
  const [hover, setHover] = useState<number>(lastActive);

  const W = 640;
  const H = 215;
  const pl = 34;
  const pr = 12;
  const pt = 14;
  const pb = 26;
  const iw = W - pl - pr;
  const ih = H - pt - pb;

  const maxV = Math.max(4, ...joiners, ...leavers) * 1.15;
  const yPos = (v: number) => pt + ih - (v / maxV) * ih;
  const slot = iw / 12;

  const j = joiners[hover] ?? 0;
  const l = leavers[hover] ?? 0;
  const net = j - l;

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="tw">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: "100%", minWidth: 440, height: "auto", display: "block", direction: "ltr" }}
          role="img"
          aria-label={`Monthly joiners and leavers for ${year}`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" style={{ stopColor: "var(--cyan)" }} />
              <stop offset="1" style={{ stopColor: "var(--brand)" }} />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((t) => {
            const val = Math.round(maxV * t);
            const yy = yPos(val);
            return (
              <g key={t}>
                <line x1={pl} x2={W - pr} y1={yy} y2={yy} stroke="var(--line)" />
                <text x={pl - 6} y={yy + 4} textAnchor="end" style={{ fill: "var(--muted)" }}>
                  {val}
                </text>
              </g>
            );
          })}

          {MONTHS.map((m, i) => {
            const x0 = pl + i * slot;
            const bw = Math.max(7, (slot - 10) / 2);
            const jH = joiners[i] > 0 ? Math.max(2, pt + ih - yPos(joiners[i])) : 0;
            const lH = leavers[i] > 0 ? Math.max(2, pt + ih - yPos(leavers[i])) : 0;
            return (
              <g key={m} onMouseEnter={() => setHover(i)} style={{ cursor: "pointer" }}>
                {i === hover && (
                  <rect
                    x={x0 + 1}
                    y={pt - 4}
                    width={slot - 2}
                    height={ih + 4}
                    rx={6}
                    fill="rgba(58,214,255,.08)"
                    stroke="rgba(58,214,255,.35)"
                  />
                )}
                {jH > 0 && (
                  <rect x={x0 + 3} y={yPos(joiners[i])} width={bw} height={jH} rx={3} fill={`url(#${gradId})`} />
                )}
                {lH > 0 && (
                  <rect
                    x={x0 + 3 + bw + 2}
                    y={yPos(leavers[i])}
                    width={bw}
                    height={lH}
                    rx={3}
                    fill="rgba(140,160,255,.32)"
                  />
                )}
                <text
                  x={x0 + slot / 2}
                  y={H - 6}
                  textAnchor="middle"
                  style={{ fill: i === hover ? "var(--ink)" : "var(--muted)", fontFamily: "var(--f-body)" }}
                >
                  {m}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="legend">
        <span>
          <i style={{ background: "linear-gradient(var(--cyan),var(--brand))", height: 10, width: 10, borderRadius: 2 }} />
          Joined
        </span>
        <span>
          <i style={{ background: "rgba(140,160,255,.32)", height: 10, width: 10, borderRadius: 2 }} />
          Left
        </span>
      </div>

      <div className="bank-contingent" style={{ marginTop: 0, flexWrap: "wrap", fontSize: 12.5 }}>
        <strong style={{ color: "var(--ink)" }}>{MONTHS[hover]} {year}</strong>
        <span className="num">
          <span style={{ color: "var(--muted)" }}>Joined: </span>
          <strong style={{ color: "var(--cyan)" }}>+{fmt(j)}</strong>
        </span>
        <span className="num">
          <span style={{ color: "var(--muted)" }}>Left: </span>
          <strong style={{ color: "var(--text)" }}>−{fmt(l)}</strong>
        </span>
        <span className="num">
          <span style={{ color: "var(--muted)" }}>Net: </span>
          <strong className={net >= 0 ? "up" : "down"}>
            {net >= 0 ? `+${fmt(net)}` : `−${fmt(Math.abs(net))}`}
          </strong>
        </span>
      </div>
    </div>
  );
}
