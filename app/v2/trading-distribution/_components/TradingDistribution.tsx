"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDmy } from "../_lib/format";
import type { FinData, GlobalFilters, OtherData, SalesData, SupplierPayablesData, TabId } from "../_lib/types";
import { FilterBar } from "./FilterBar";
import { BudgetTab, OtherIncomeTab, RebatesTab, SupplierPayablesTab } from "./tabs/FinanceTabs";
import { ArAgeingTab, FleetOverviewTab, StockAgeingTab, StockPositionTab, TtdTrucksTab } from "./tabs/OperationsTabs";
import { BrandTab, CustomerTab, ItemTab, OverviewTab, ReturnAlertsTab, ReturnsTab, SalesmanTab } from "./tabs/SalesTabs";
import "./trading-distribution.css";

type NavItem = [TabId, string] | ["|"];

const NAV_ITEMS: NavItem[] = [
  ["overview", "Overview"],
  ["brand", "Brand"],
  ["item", "Item"],
  ["cust", "Customer"],
  ["sman", "Salesman"],
  ["ret", "Sales Returns"],
  ["alert", "Return Alerts"],
  ["|"],
  ["dts", "DTS Salesman"],
  ["|"],
  ["budget", "Budget vs Actual"],
  ["oi", "Other Income"],
  ["rebate", "Rebates"],
  ["|"],
  ["stock", "Stock Ageing"],
  ["stockpos", "Stock Position"],
  ["|"],
  ["ar", "AR Ageing"],
  ["|"],
  ["ttd", "TTD Delivery Trucks"],
  ["fleet", "Fleet Overview – All Companies"],
  ["|"],
  ["supplier", "Supplier Payables"],
];

const SALES_TABS = new Set<TabId>(["overview", "brand", "item", "cust", "sman", "ret", "alert", "dts"]);

interface LoadedPayload {
  sales: SalesData;
  other: OtherData;
  fin: FinData;
  payables: SupplierPayablesData;
}

let cachedPromise: Promise<LoadedPayload> | null = null;

function loadAllData(): Promise<LoadedPayload> {
  cachedPromise ??= (async () => {
    const [salesRes, otherRes, finRes, payablesRes] = await Promise.all([
      fetch("/v2/data/sales.json"),
      fetch("/v2/data/other.json"),
      fetch("/v2/data/fin.json"),
      fetch("/v2/data/supplier-payables.json"),
    ]);
    if (!salesRes.ok) throw new Error(`sales.json: HTTP ${salesRes.status}`);
    if (!otherRes.ok) throw new Error(`other.json: HTTP ${otherRes.status}`);
    if (!finRes.ok) throw new Error(`fin.json: HTTP ${finRes.status}`);
    if (!payablesRes.ok) throw new Error(`supplier-payables.json: HTTP ${payablesRes.status}`);
    const [sales, other, fin, payables] = (await Promise.all([
      salesRes.json(),
      otherRes.json(),
      finRes.json(),
      payablesRes.json(),
    ])) as [SalesData, OtherData, FinData, SupplierPayablesData];
    return { sales, other, fin, payables };
  })();
  cachedPromise.catch(() => {
    cachedPromise = null;
  });
  return cachedPromise;
}

export function TradingDistribution() {
  const [data, setData] = useState<LoadedPayload | null>(null);
  const [error, setError] = useState<string>("");
  const [tab, setTab] = useState<TabId>("overview");
  const [filters, setFilters] = useState<GlobalFilters>({
    from: 0,
    to: 0,
    op: -1,
    ch: -1,
    st: -1,
    it: -1,
    brand: -1,
  });

  useEffect(() => {
    let cancelled = false;
    loadAllData()
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setFilters({
          from: 0,
          to: Math.max(0, payload.sales.months.length - 1),
          op: -1,
          ch: -1,
          st: -1,
          it: -1,
          brand: -1,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "unknown error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function resetFilters() {
    if (!data) return;
    setFilters({
      from: 0,
      to: Math.max(0, data.sales.months.length - 1),
      op: -1,
      ch: -1,
      st: -1,
      it: -1,
      brand: -1,
    });
  }

  return (
    <div className="v2td">
      <header className="v2td-head">
        <div className="v2td-head-left">
          <Link href="/dashboard" className="v2td-back">
            ← One Transind
          </Link>
          <h1>Trading &amp; Distribution Dashboard</h1>
        </div>
        {data && (
          <div className="v2td-sub">
            <span className="v2td-pill">
              <span className="v2td-dot" />
              Live DB connected
            </span>
            <span>Sales to {formatDmy(data.sales.lastDate)}</span>
            {data.other.arDate && <span>· AR {formatDmy(data.other.arDate)}</span>}
            {data.other.stockDate && <span>· Stock {formatDmy(data.other.stockDate)}</span>}
          </div>
        )}
      </header>

      {!data && !error && <p style={{ padding: 30, color: "#6b7686" }}>Loading data…</p>}

      {error && (
        <div
          style={{
            margin: 20,
            padding: 14,
            background: "#fff7e6",
            border: "1px solid #f1d49b",
            borderRadius: 8,
          }}
        >
          Could not load dashboard data: {error}
        </div>
      )}

      {data && (
        <>
          {SALES_TABS.has(tab) && (
            <FilterBar sales={data.sales} filters={filters} onChange={setFilters} onReset={resetFilters} />
          )}

          <nav className="v2td-nav" aria-label="Dashboard sections">
            {NAV_ITEMS.map((item, idx) =>
              item[0] === "|" ? (
                <span className="sep" key={`sep-${idx}`} />
              ) : (
                <button
                  key={item[0]}
                  type="button"
                  className={tab === item[0] ? "on" : undefined}
                  onClick={() => setTab(item[0])}
                >
                  {item[1]}
                </button>
              ),
            )}
          </nav>

          <main>
            {tab === "overview" && (
              <OverviewTab sales={data.sales} filters={filters} currentMonth={data.fin.currentMonth} />
            )}
            {tab === "brand" && (
              <BrandTab sales={data.sales} filters={filters} currentMonth={data.fin.currentMonth} />
            )}
            {tab === "item" && <ItemTab sales={data.sales} filters={filters} />}
            {tab === "cust" && <CustomerTab sales={data.sales} filters={filters} />}
            {tab === "sman" && <SalesmanTab key="sman" sales={data.sales} filters={filters} fixedOp={-1} />}
            {tab === "dts" && (
              <SalesmanTab
                key="dts"
                sales={data.sales}
                filters={filters}
                fixedOp={data.sales.dims.op.indexOf("DTS")}
              />
            )}
            {tab === "ret" && <ReturnsTab sales={data.sales} filters={filters} />}
            {tab === "alert" && <ReturnAlertsTab sales={data.sales} filters={filters} />}
            {tab === "budget" && <BudgetTab fin={data.fin} sales={data.sales} />}
            {tab === "oi" && <OtherIncomeTab fin={data.fin} />}
            {tab === "rebate" && <RebatesTab fin={data.fin} />}
            {tab === "stock" && <StockAgeingTab other={data.other} />}
            {tab === "stockpos" && <StockPositionTab other={data.other} />}
            {tab === "ar" && <ArAgeingTab other={data.other} />}
            {tab === "ttd" && <TtdTrucksTab other={data.other} sales={data.sales} />}
            {tab === "fleet" && <FleetOverviewTab other={data.other} />}
            {tab === "supplier" && <SupplierPayablesTab payables={data.payables} />}
          </main>
        </>
      )}
    </div>
  );
}
