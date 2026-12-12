"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { fmt, MONTHS } from "@/lib/format";

export type TrendMetric = { key: string; label: string; note: string; color: string; values: number[]; upIsGood: boolean; startAtZero: boolean };
export type TrendText = { zero: string; table: string; date: string; value: string; change: string; noChange: string; vs: string; hint: string };

const dayLabel = (date: string) => `${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
/** 217.42 M, 48.1 K or 950: the size that is easiest to read. */
const compact = (v: number) => (Math.abs(v) >= 1e6 ? `${fmt(v / 1e6, 2)} M` : Math.abs(v) >= 1e3 ? `${fmt(v / 1e3, 1)} K` : fmt(v));
const moved = (metric: TrendMetric, change: number | null) => (change === null || change === 0 ? "var(--muted)" : change > 0 === metric.upIsGood ? "var(--good)" : "var(--bad)");

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)));
    observer.observe(el); setWidth(Math.floor(el.clientWidth));
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Cards on top (latest figure, change since the report before, a tiny line); click one to see it as a large chart you can hover or step through with the arrow keys. */
export function BankTrendExplorer({ dates, metrics, text }: { dates: string[]; metrics: TrendMetric[]; text: TrendText }) {
  const [selected, setSelected] = useState(metrics[0]?.key);
  const metric = metrics.find((m) => m.key === selected) ?? metrics[0];
  if (!metric || !dates.length) return <p className="empty">No data for this period</p>;
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, marginBottom: 18 }}>
        {metrics.map((m) => <Card key={m.key} metric={m} active={m.key === metric.key} onPick={() => setSelected(m.key)} dates={dates} text={text} />)}
      </div>
      <BigChart key={metric.key} dates={dates} metric={metric} text={text} />
    </div>
  );
}

function Card({ metric, active, onPick, dates, text }: { metric: TrendMetric; active: boolean; onPick: () => void; dates: string[]; text: TrendText }) {
  const v = metric.values, latest = v[v.length - 1], change = v.length > 1 ? latest - v[v.length - 2] : null;
  const lo = Math.min(...v), span = Math.max(...v) - lo || 1, W = 160, H = 34;
  const x = (i: number) => (v.length === 1 ? W / 2 : (i / (v.length - 1)) * W), y = (n: number) => H - 3 - ((n - lo) / span) * (H - 6);
  return (
    <button type="button" onClick={onPick} aria-pressed={active} style={{ textAlign: "start", cursor: "pointer", padding: "12px 14px", borderRadius: 12, color: "var(--ink)", background: active ? "rgba(91,124,255,.14)" : "rgba(255,255,255,.03)", border: `1px solid ${active ? "var(--brand)" : "var(--line)"}` }}>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{metric.label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, margin: "2px 0" }}>{compact(latest)}</div>
      <div style={{ fontSize: 12.5, color: moved(metric, change), minHeight: 18 }}>
        {change === null ? "" : change === 0 ? text.noChange : `${change > 0 ? "▲" : "▼"} ${compact(Math.abs(change))}`} {change !== null && <span style={{ color: "var(--muted)" }}>{text.vs} {dayLabel(dates[dates.length - 2])}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" aria-hidden="true" style={{ marginTop: 6 }}>
        <path d={v.map((n, i) => `${i ? "L" : "M"}${x(i)},${y(n)}`).join("")} fill="none" stroke={metric.color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
      </svg>
    </button>
  );
}

function BigChart({ dates, metric, text }: { dates: string[]; metric: TrendMetric; text: TrendText }) {
  const [wrap, width] = useWidth();
  const [zero, setZero] = useState(metric.startAtZero);
  const [hover, setHover] = useState<number | null>(null);
  const v = metric.values;
  const W = Math.max(320, width), H = W < 560 ? 280 : 360, pl = 70, pr = 28, pt = 24, pb = 36, iw = W - pl - pr, ih = H - pt - pb;

  // Axis: round steps (1, 2 or 5 times a power of ten). Unless "start at zero" is ticked, it starts near the lowest value so small changes show.
  const lowest = Math.min(...v), highest = Math.max(...v), pad = zero ? 0 : Math.max(highest - lowest, Math.abs(highest) * 0.02, 1) * 0.3;
  const from = zero ? Math.min(0, lowest) : lowest - pad, to = Math.max(zero ? highest : highest + pad, from + 1);
  const rawStep = (to - from) / 5, mag = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rawStep) ?? 10 * mag;
  const bottom = Math.floor(from / step) * step, top = Math.ceil(to / step) * step;
  const ticks: number[] = []; for (let t = bottom; t <= top + step / 2; t += step) ticks.push(t);
  const peak = Math.max(1, ...v.map(Math.abs)), unit = peak >= 1e6 ? { f: 1e6, u: " M" } : peak >= 1e3 ? { f: 1e3, u: " K" } : { f: 1, u: "" };
  const decimals = step / unit.f >= 1 ? 0 : step / unit.f >= 0.1 ? 1 : 2;

  const t0 = Date.parse(dates[0]), span = Date.parse(dates[dates.length - 1]) - t0;
  const x = (i: number) => (span === 0 ? pl + iw / 2 : pl + ((Date.parse(dates[i]) - t0) / span) * iw);
  const y = (n: number) => pt + ih - ((n - bottom) / (top - bottom)) * ih;
  const shown = new Set<number>(); let lastX = Infinity;
  for (let i = dates.length - 1; i >= 0; i--) if (lastX - x(i) >= 56 || i === dates.length - 1) { shown.add(i); lastX = x(i); }

  const nearest = (px: number) => dates.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0);
  const onMove = (e: PointerEvent<SVGSVGElement>) => setHover(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left));
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setHover((h) => Math.min(dates.length - 1, Math.max(0, (h ?? dates.length - 1) + (e.key === "ArrowLeft" ? -1 : 1)))); }
    if (e.key === "Escape") setHover(null);
  };
  const active = hover ?? dates.length - 1, previous = active > 0 ? v[active - 1] : null, change = previous === null ? null : v[active] - previous;
  const boxW = 210, boxH = 66, bx = Math.min(Math.max(x(active) - boxW / 2, pl), W - pr - boxW), by = Math.max(y(v[active]) - boxH - 14, 2);

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <div><h3 style={{ margin: 0 }}>{metric.label}</h3><p className="note" style={{ margin: "2px 0 0" }}>{metric.note}</p></div>
        <label style={{ fontSize: 13, color: "var(--muted)", cursor: "pointer", display: "inline-flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" checked={zero} onChange={(e) => setZero(e.target.checked)} /> {text.zero}
        </label>
      </div>
      <div ref={wrap} style={{ width: "100%", marginTop: 8 }}>
        {width > 0 && (
          <svg width={W} height={H} role="img" aria-label={`${metric.label}. ${text.hint}`} tabIndex={0} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} onKeyDown={onKey} style={{ display: "block", direction: "ltr", fontSize: 13, touchAction: "pan-y", outlineOffset: 2 }}>
            {ticks.map((t) => <g key={t}><line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={pl - 10} y={y(t) + 4} textAnchor="end" style={{ fill: "var(--muted)" }}>{fmt(t / unit.f, decimals)}{unit.u}</text></g>)}
            {dates.map((d, i) => shown.has(i) && <text key={d} x={x(i)} y={H - 10} textAnchor={i === dates.length - 1 && dates.length > 1 ? "end" : "middle"} style={{ fill: i === active ? "var(--ink)" : "var(--muted)", fontFamily: "var(--f-body)" }}>{dayLabel(d)}</text>)}
            <line x1={x(active)} x2={x(active)} y1={pt} y2={pt + ih} stroke={metric.color} strokeOpacity="0.5" strokeDasharray="4 4" />
            <path d={v.map((n, i) => `${i ? "L" : "M"}${x(i)},${y(n)}`).join("")} fill="none" stroke={metric.color} strokeWidth="2.6" strokeLinejoin="round" />
            {v.map((n, i) => <circle key={dates[i]} cx={x(i)} cy={y(n)} r={i === active ? 6 : 4} fill={metric.color} stroke="var(--panel)" strokeWidth="2" />)}
            <g pointerEvents="none">
              <rect x={bx} y={by} width={boxW} height={boxH} rx="8" fill="var(--panel)" fillOpacity="0.97" stroke={metric.color} strokeOpacity="0.7" />
              <text x={bx + 12} y={by + 20} style={{ fill: "var(--muted)" }}>{dayLabel(dates[active])}</text>
              <text x={bx + 12} y={by + 41} style={{ fill: "var(--ink)", fontSize: 17, fontWeight: 700 }}>{fmt(v[active])} QAR</text>
              <text x={bx + 12} y={by + 58} style={{ fill: moved(metric, change), fontSize: 12 }}>{change === null ? "" : change === 0 ? text.noChange : `${change > 0 ? "▲" : "▼"} ${compact(Math.abs(change))} ${text.vs} ${dayLabel(dates[active - 1])}`}</text>
            </g>
          </svg>
        )}
      </div>
      <p className="note" style={{ margin: "4px 0 10px" }}>{text.hint}</p>
      <h4 style={{ margin: "6px 0" }}>{text.table}</h4>
      <div className="tw scroll" style={{ maxHeight: 260 }}>
        <table>
          <thead><tr><th>{text.date}</th><th>{text.value}</th><th>{text.change}</th></tr></thead>
          <tbody>{[...dates.keys()].reverse().map((i) => {
            const delta = i > 0 ? v[i] - v[i - 1] : null;
            return <tr key={dates[i]} onMouseEnter={() => setHover(i)} style={i === active ? { background: "rgba(91,124,255,.12)" } : undefined}>
              <td>{dates[i]}</td><td>{fmt(v[i])}</td><td style={{ color: moved(metric, delta) }}>{delta === null ? "—" : delta === 0 ? text.noChange : `${delta > 0 ? "▲" : "▼"} ${fmt(Math.abs(delta))}`}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  );
}
