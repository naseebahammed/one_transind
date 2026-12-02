"use client";

import type { ReactNode } from "react";

export interface KpiItem {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "neg" | "pos" | "warn" | "";
}

export function KpiGrid({ items }: { items: KpiItem[] }) {
  return (
    <div className="kpis">
      {items.map((item, idx) => (
        <div className="kpi" key={`${item.label}-${idx}`}>
          <small>{item.label}</small>
          <b className={item.tone || undefined}>{item.value}</b>
          <i>{item.sub ?? ""}</i>
        </div>
      ))}
    </div>
  );
}

export function SignedPercent({ value }: { value: number }) {
  if (!Number.isFinite(value)) return <>–</>;
  const pct = (value * 100).toFixed(1);
  return <span className={value < 0 ? "neg" : "pos"}>{value > 0 ? `+${pct}%` : `${pct}%`}</span>;
}

export function AchievementBadge({ value }: { value: number }) {
  if (!Number.isFinite(value)) return <>–</>;
  const cls = value >= 1 ? "pos" : value >= 0.9 ? "warn" : "neg";
  return <span className={cls}>{(value * 100).toFixed(0)}%</span>;
}
