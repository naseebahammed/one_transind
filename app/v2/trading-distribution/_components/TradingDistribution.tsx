"use client";

import Link from "next/link";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { CurrentStockData } from "@/lib/current-stock";
import {
  mergeOtherSlices,
  mergeSalesSlices,
  type ArAgeingData,
  type FleetOperationsData,
  type SalesCoreData,
  type SalesCustomersData,
  type SalesItemsData,
  type SalesReturnsData,
  type SalesSalesmenData,
  type StockOperationsData,
} from "@/lib/v2-trading-slices";
import { formatDmy } from "../_lib/format";
import type { FinData, GlobalFilters, SupplierPayablesData, TabId } from "../_lib/types";
import { FilterBar } from "./FilterBar";
import { BrandTab, CustomerTab, ItemTab, OverviewTab, ReturnAlertsTab, ReturnsTab, SalesmanTab } from "./tabs/SalesTabs";
import "./trading-distribution.css";

const loadFinanceTabs = () => import("./tabs/FinanceTabs");
const loadOperationsTabs = () => import("./tabs/OperationsTabs");
const loadCurrentStockTab = () => import("./tabs/CurrentStockTab");

const BudgetTab = lazy(() => loadFinanceTabs().then((m) => ({ default: m.BudgetTab })));
const OtherIncomeTab = lazy(() => loadFinanceTabs().then((m) => ({ default: m.OtherIncomeTab })));
const RebatesTab = lazy(() => loadFinanceTabs().then((m) => ({ default: m.RebatesTab })));
const SupplierPayablesTab = lazy(() => loadFinanceTabs().then((m) => ({ default: m.SupplierPayablesTab })));

const ArAgeingTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.ArAgeingTab })));
const FleetOverviewTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.FleetOverviewTab })));
const StockAgeingTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.StockAgeingTab })));
const StockPositionTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.StockPositionTab })));
const TtdTrucksTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.TtdTrucksTab })));

const CurrentStockTab = lazy(() => loadCurrentStockTab().then((m) => ({ default: m.CurrentStockTab })));

type CategoryId = "sales" | "finance" | "inventory" | "ar_ap" | "fleet";

interface NavCategory {
  id: CategoryId;
  label: string;
  tabs: [TabId, string][];
}

const NAV_CATEGORIES: NavCategory[] = [
  {
    id: "sales",
    label: "Sales",
    tabs: [
      ["overview", "Overview"],
      ["brand", "Brand"],
      ["item", "Item"],
      ["cust", "Customer"],
      ["sman", "Salesman"],
      ["dts", "DTS Salesman"],
      ["ret", "Sales Returns"],
      ["alert", "Return Alerts"],
    ],
  },
  {
    id: "finance",
    label: "Finance",
    tabs: [
      ["budget", "Budget vs Actual"],
      ["oi", "Other Income"],
      ["rebate", "Rebates"],
    ],
  },
  {
    id: "inventory",
    label: "Inventory",
    tabs: [
      ["stock", "Stock Ageing"],
      ["stockpos", "Stock Position"],
      ["currentstock", "Current Stock"],
    ],
  },
  {
    id: "ar_ap",
    label: "AR & Payables",
    tabs: [
      ["ar", "AR Ageing"],
      ["supplier", "Supplier Payables"],
    ],
  },
  {
    id: "fleet",
    label: "Fleet",
    tabs: [
      ["ttd", "TTD Delivery Trucks"],
      ["fleet", "Fleet Overview"],
    ],
  },
];

const SALES_TABS = new Set<TabId>(["overview", "brand", "item", "cust", "sman", "ret", "alert", "dts"]);

type DataKey =
  | "salesCore"
  | "salesItems"
  | "salesCustomers"
  | "salesSalesmen"
  | "salesReturns"
  | "stockOps"
  | "fleet"
  | "ar"
  | "fin"
  | "payables"
  | "currentStock";

const DATA_URLS: Record<DataKey, string> = {
  salesCore: "/v2/data/sales-core.json",
  salesItems: "/v2/data/sales-items.json",
  salesCustomers: "/v2/data/sales-customers.json",
  salesSalesmen: "/v2/data/sales-salesmen.json",
  salesReturns: "/v2/data/sales-returns.json",
  stockOps: "/v2/data/stock-operations.json",
  fleet: "/v2/data/fleet.json",
  ar: "/v2/data/ar.json",
  fin: "/v2/data/fin.json",
  payables: "/v2/data/supplier-payables.json",
  currentStock: "/v2/data/current-stock.json",
};

interface DataTypeMap {
  salesCore: SalesCoreData;
  salesItems: SalesItemsData;
  salesCustomers: SalesCustomersData;
  salesSalesmen: SalesSalesmenData;
  salesReturns: SalesReturnsData;
  stockOps: StockOperationsData;
  fleet: FleetOperationsData;
  ar: ArAgeingData;
  fin: FinData;
  payables: SupplierPayablesData;
  currentStock: CurrentStockData;
}

const inflightPromises = new Map<DataKey, Promise<unknown>>();

function fetchDataset<K extends DataKey>(key: K): Promise<DataTypeMap[K]> {
  const existing = inflightPromises.get(key) as Promise<DataTypeMap[K]> | undefined;
  if (existing) return existing;
  const promise = (async () => {
    const response = await fetch(DATA_URLS[key], { credentials: "include" });
    if (!response.ok) {
      const detail = response.status === 503 ? await response.text() : ""; // 503 carries a readable reason, e.g. a database that is not configured
      throw new Error(`${key}: HTTP ${response.status}${detail ? ` — ${detail}` : ""}`);
    }
    return (await response.json()) as DataTypeMap[K];
  })();
  inflightPromises.set(key, promise);
  promise.catch(() => {
    inflightPromises.delete(key);
  });
  return promise;
}

function requiredDatasetsForTab(tab: TabId): DataKey[] {
  if (tab === "overview" || tab === "brand") return ["salesCore"];
  if (tab === "item") return ["salesCore", "salesItems"];
  if (tab === "cust") return ["salesCore", "salesCustomers"];
  if (tab === "sman" || tab === "dts") return ["salesCore", "salesSalesmen"];
  if (tab === "ret" || tab === "alert") return ["salesCore", "salesItems", "salesCustomers", "salesReturns"];
  if (tab === "budget") return ["fin", "salesCore"];
  if (tab === "oi" || tab === "rebate") return ["fin"];
  if (tab === "supplier") return ["payables"];
  if (tab === "currentstock") return ["currentStock"];
  if (tab === "ar") return ["ar"];
  if (tab === "ttd") return ["fleet", "salesCore"];
  if (tab === "fleet") return ["fleet"];
  return ["stockOps"];
}

function datasetsForCategory(categoryId: CategoryId): DataKey[] {
  if (categoryId === "sales") return ["salesCore"];
  if (categoryId === "finance") return ["fin"];
  if (categoryId === "inventory") return ["stockOps"];
  if (categoryId === "ar_ap") return ["ar", "payables"];
  return ["fleet"];
}

function warmBundleForCategory(categoryId: CategoryId) {
  if (categoryId === "finance") void loadFinanceTabs();
  else if (categoryId === "inventory" || categoryId === "fleet") void loadOperationsTabs();
  else if (categoryId === "ar_ap") {
    void loadOperationsTabs();
    void loadFinanceTabs();
  }
}

function warmBundleForTab(tab: TabId) {
  if (tab === "budget" || tab === "oi" || tab === "rebate" || tab === "supplier") void loadFinanceTabs();
  else if (tab === "currentstock") void loadCurrentStockTab();
  else if (tab === "stock" || tab === "stockpos" || tab === "ar" || tab === "ttd" || tab === "fleet") {
    void loadOperationsTabs();
  }
}

export function TradingDistribution() {
  const [loaded, setLoaded] = useState<Partial<DataTypeMap>>({});
  const [error, setError] = useState<string>("");
  const [tab, setTab] = useState<TabId>("overview");
  const [lastTabByCategory, setLastTabByCategory] = useState<Partial<Record<CategoryId, TabId>>>({});
  const [filters, setFilters] = useState<GlobalFilters>({
    from: 0,
    to: 0,
    op: -1,
    ch: -1,
    st: -1,
    it: -1,
    brand: -1,
  });
  const rangeInitializedRef = useRef(false);

  const sales = useMemo(
    () =>
      mergeSalesSlices({
        core: loaded.salesCore ?? null,
        items: loaded.salesItems ?? null,
        customers: loaded.salesCustomers ?? null,
        salesmen: loaded.salesSalesmen ?? null,
        returns: loaded.salesReturns ?? null,
      }),
    [loaded.salesCore, loaded.salesItems, loaded.salesCustomers, loaded.salesSalesmen, loaded.salesReturns],
  );

  const other = useMemo(
    () =>
      mergeOtherSlices({
        stock: loaded.stockOps ?? null,
        fleet: loaded.fleet ?? null,
        ar: loaded.ar ?? null,
      }),
    [loaded.stockOps, loaded.fleet, loaded.ar],
  );

  const fin = loaded.fin ?? null;
  const payables = loaded.payables ?? null;
  const currentStock = loaded.currentStock ?? null;

  const activeCategory =
    NAV_CATEGORIES.find((cat) => cat.tabs.some(([id]) => id === tab)) ?? NAV_CATEGORIES[0];

  function selectTab(nextTab: TabId, catId: CategoryId) {
    setError("");
    setTab(nextTab);
    setLastTabByCategory((prev) => ({ ...prev, [catId]: nextTab }));
  }

  function selectCategory(cat: NavCategory) {
    const remembered = lastTabByCategory[cat.id];
    const target = remembered && cat.tabs.some(([id]) => id === remembered) ? remembered : cat.tabs[0][0];
    selectTab(target, cat.id);
  }

  function warmCategory(categoryId: CategoryId) {
    warmBundleForCategory(categoryId);
    for (const key of datasetsForCategory(categoryId)) {
      void fetchDataset(key).catch(() => undefined);
    }
  }

  function warmTab(tabId: TabId) {
    warmBundleForTab(tabId);
    for (const key of requiredDatasetsForTab(tabId)) {
      void fetchDataset(key).catch(() => undefined);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const required = requiredDatasetsForTab(tab);
    const toFetch = new Set<DataKey>(required);
    if (tab === "overview" || tab === "brand") toFetch.add("fin");

    for (const key of toFetch) {
      if (loaded[key] !== undefined) continue;
      const isRequired = required.includes(key);
      fetchDataset(key)
        .then((value) => {
          if (cancelled) return;
          setLoaded((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
          if (key === "salesCore" && !rangeInitializedRef.current) {
            rangeInitializedRef.current = true;
            const core = value as SalesCoreData;
            setFilters((prev) => ({
              ...prev,
              from: 0,
              to: Math.max(0, core.months.length - 1),
            }));
          }
        })
        .catch((err) => {
          if (!cancelled && isRequired) {
            setError(err instanceof Error ? err.message : "unknown error");
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [tab, loaded]);

  function resetFilters() {
    if (!sales) return;
    setFilters({
      from: 0,
      to: Math.max(0, sales.months.length - 1),
      op: -1,
      ch: -1,
      st: -1,
      it: -1,
      brand: -1,
    });
  }

  const tabReady = requiredDatasetsForTab(tab).every((key) => loaded[key] !== undefined);

  return (
    <div className="v2td">
      <header className="v2td-head">
        <div className="v2td-head-left">
          <Link href="/dashboard" className="v2td-back">
            ← One Transind
          </Link>
          <h1>Trading &amp; Distribution Dashboard</h1>
        </div>
        {(sales || other) && (
          <div className="v2td-sub">
            <span className="v2td-pill">
              <span className="v2td-dot" />
              Live DB connected
            </span>
            {sales && <span>Sales to {formatDmy(sales.lastDate)}</span>}
            {other?.arDate && <span>· AR {formatDmy(other.arDate)}</span>}
            {other?.stockDate && <span>· Stock {formatDmy(other.stockDate)}</span>}
          </div>
        )}
      </header>

      <div className="v2td-nav-wrap">
        <nav className="v2td-catbar" aria-label="Dashboard categories">
          {NAV_CATEGORIES.map((cat) => {
            const isActive = cat.id === activeCategory.id;
            return (
              <button
                key={cat.id}
                type="button"
                className={isActive ? "on" : undefined}
                onMouseEnter={() => warmCategory(cat.id)}
                onFocus={() => warmCategory(cat.id)}
                onClick={() => selectCategory(cat)}
              >
                <span>{cat.label}</span>
                <span className="v2td-cat-count">{cat.tabs.length}</span>
              </button>
            );
          })}
        </nav>

        <nav className="v2td-subbar" aria-label={`${activeCategory.label} views`}>
          {activeCategory.tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={tab === id ? "on" : undefined}
              onMouseEnter={() => warmTab(id)}
              onFocus={() => warmTab(id)}
              onClick={() => selectTab(id, activeCategory.id)}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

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

      {!tabReady && !error && <p style={{ padding: 30, color: "#6b7686" }}>Loading data…</p>}

      {tabReady && (
        <>
          {sales && SALES_TABS.has(tab) && (
            <FilterBar sales={sales} filters={filters} onChange={setFilters} onReset={resetFilters} />
          )}

          <main>
            <Suspense fallback={<p style={{ padding: 30, color: "#6b7686" }}>Loading view…</p>}>
              {tab === "overview" && sales && (
                <OverviewTab sales={sales} filters={filters} currentMonth={fin?.currentMonth} />
              )}
              {tab === "brand" && sales && (
                <BrandTab sales={sales} filters={filters} currentMonth={fin?.currentMonth} />
              )}
              {tab === "item" && sales && <ItemTab sales={sales} filters={filters} />}
              {tab === "cust" && sales && <CustomerTab sales={sales} filters={filters} />}
              {tab === "sman" && sales && <SalesmanTab key="sman" sales={sales} filters={filters} fixedOp={-1} />}
              {tab === "dts" && sales && (
                <SalesmanTab
                  key="dts"
                  sales={sales}
                  filters={filters}
                  fixedOp={sales.dims.op.indexOf("DTS")}
                />
              )}
              {tab === "ret" && sales && <ReturnsTab sales={sales} filters={filters} />}
              {tab === "alert" && sales && <ReturnAlertsTab sales={sales} filters={filters} />}
              {tab === "budget" && fin && sales && <BudgetTab fin={fin} sales={sales} />}
              {tab === "oi" && fin && <OtherIncomeTab fin={fin} />}
              {tab === "rebate" && fin && <RebatesTab fin={fin} />}
              {tab === "stock" && other && <StockAgeingTab other={other} />}
              {tab === "stockpos" && other && <StockPositionTab other={other} />}
              {tab === "currentstock" && currentStock && <CurrentStockTab data={currentStock} />}
              {tab === "ar" && other && <ArAgeingTab other={other} />}
              {tab === "ttd" && other && sales && <TtdTrucksTab other={other} sales={sales} />}
              {tab === "fleet" && other && <FleetOverviewTab other={other} />}
              {tab === "supplier" && payables && <SupplierPayablesTab payables={payables} />}
            </Suspense>
          </main>
        </>
      )}
    </div>
  );
}
