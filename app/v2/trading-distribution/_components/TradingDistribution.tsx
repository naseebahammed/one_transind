"use client";
import { useEffect, useState } from "react";
import "./trading-distribution.css";

// The dashboard script draws into #bar, #nav and #main itself (tables, Chart.js charts, filters). React renders those three empty
// elements once and never gives them children, so it never fights the script over what is inside them.
const DATA_FILES = ["sales", "other", "fin"] as const;
let dataPromise: Promise<unknown[]> | null = null;

function loadData() {
  dataPromise ??= Promise.all(DATA_FILES.map(async (name) => {
    const response = await fetch(`/v2/data/${name}.json`);
    if (!response.ok) throw new Error(`${name}.json: HTTP ${response.status}`);
    return response.json();
  }));
  dataPromise.catch(() => { dataPromise = null; }); // a failed load can be tried again
  return dataPromise;
}

export function TradingDistribution() {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    let stop = () => {};
    (async () => {
      try {
        const [[D, O, F], chart, dashboard] = await Promise.all([loadData(), import("../_lib/chart.min.js"), import("../_lib/dashboard.js")]);
        if (cancelled) return;
        stop = dashboard.mountDashboard({ D, O, F, Chart: chart.default });
        setStatus("ready");
      } catch (error) {
        if (cancelled) return;
        setMessage(error instanceof Error ? error.message : "unknown error");
        setStatus("failed");
      }
    })();
    return () => { cancelled = true; stop(); };
  }, []);

  return (
    <div className="v2td">
      <header><h1>Trading &amp; Distribution Dashboard</h1></header>
      {status === "loading" && <p style={{ padding: 30, color: "#6b7686" }}>Loading data…</p>}
      {status === "failed" && <div style={{ margin: 20, padding: 14, background: "#fff7e6", border: "1px solid #f1d49b", borderRadius: 8 }}>Could not load dashboard data: {message}</div>}
      <div style={{ display: status === "ready" ? undefined : "none" }}>
        <div className="bar" id="bar" suppressHydrationWarning />
        <nav id="nav" suppressHydrationWarning />
        <main id="main" suppressHydrationWarning />
      </div>
    </div>
  );
}
