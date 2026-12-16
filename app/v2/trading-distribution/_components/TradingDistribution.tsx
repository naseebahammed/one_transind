"use client";

import Link from "next/link";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { CurrentStockData } from "@/lib/current-stock";
import type { CustomerRebateData, SalesExpenseData } from "@/lib/v2-rebate-expense-data";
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
import { NAV_CATEGORIES, SALES_TABS, type CategoryId, type NavCategory } from "../_lib/nav";
import type { FinData, GlobalFilters, ManagerTargetsData, SupplierPayablesData, TabId } from "../_lib/types";
import { FilterBarSkeleton, TabSkeleton } from "./DashboardSkeleton";
import { FilterBar } from "./FilterBar";
import { ManagerTargetsTab } from "./tabs/ManagerTargetsTab";
import { BrandTab, CustomerTab, ItemTab, OverviewTab, ReturnAlertsTab, ReturnsTab, SalesmanTab } from "./tabs/SalesTabs";
import "./trading-distribution.css";

const loadFinanceTabs = () => import("./tabs/FinanceTabs");
const loadOperationsTabs = () => import("./tabs/OperationsTabs");
const loadCurrentStockTab = () => import("./tabs/CurrentStockTab");
const loadRebateExpenseTabs = () => import("./tabs/RebateExpenseTabs");

const BudgetTab = lazy(() => loadFinanceTabs().then((m) => ({ default: m.BudgetTab })));
const OtherIncomeTab = lazy(() => loadFinanceTabs().then((m) => ({ default: m.OtherIncomeTab })));
const RebatesTab = lazy(() => loadFinanceTabs().then((m) => ({ default: m.RebatesTab })));
const SupplierPayablesTab = lazy(() => loadFinanceTabs().then((m) => ({ default: m.SupplierPayablesTab })));

const ArAgeingTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.ArAgeingTab })));
const FleetOverviewTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.FleetOverviewTab })));
const StockAgeingTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.StockAgeingTab })));
const StockPositionTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.StockPositionTab })));
const TtdTrucksTab = lazy(() => loadOperationsTabs().then((m) => ({ default: m.TtdTrucksTab })));

const CustomerRebateTab = lazy(() => loadRebateExpenseTabs().then((m) => ({ default: m.CustomerRebateTab })));
const SalesExpenseTab = lazy(() => loadRebateExpenseTabs().then((m) => ({ default: m.SalesExpenseTab })));

const CurrentStockTab = lazy(() => loadCurrentStockTab().then((m) => ({ default: m.CurrentStockTab })));

type DataKey =
  | "salesCore"
  | "salesItems"
  | "salesCustomers"
  | "salesSalesmen"
  | "salesReturns"
  | "managerTargets"
  | "stockOps"
  | "fleet"
  | "ar"
  | "fin"
  | "payables"
  | "currentStock"
  | "customerRebate"
  | "salesExpense";

const DATA_URLS: Record<DataKey, string> = {
  salesCore: "/v2/data/sales-core.json",
  salesItems: "/v2/data/sales-items.json",
  salesCustomers: "/v2/data/sales-customers.json",
  salesSalesmen: "/v2/data/sales-salesmen.json",
  salesReturns: "/v2/data/sales-returns.json",
  managerTargets: "/v2/data/manager-targets.json",
  stockOps: "/v2/data/stock-operations.json",
  fleet: "/v2/data/fleet.json",
  ar: "/v2/data/ar.json",
  fin: "/v2/data/fin.json",
  payables: "/v2/data/supplier-payables.json",
  currentStock: "/v2/data/current-stock.json",
  customerRebate: "/v2/data/customer-rebate.json",
  salesExpense: "/v2/data/sales-expense.json",
};

interface DataTypeMap {
  salesCore: SalesCoreData;
  salesItems: SalesItemsData;
  salesCustomers: SalesCustomersData;
  salesSalesmen: SalesSalesmenData;
  salesReturns: SalesReturnsData;
  managerTargets: ManagerTargetsData;
  stockOps: StockOperationsData;
  fleet: FleetOperationsData;
  ar: ArAgeingData;
  fin: FinData;
  payables: SupplierPayablesData;
  currentStock: CurrentStockData;
  customerRebate: CustomerRebateData;
  salesExpense: SalesExpenseData;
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
  if (tab === "managers") return ["managerTargets"];
  if (tab === "ret" || tab === "alert") return ["salesCore", "salesItems", "salesCustomers", "salesReturns"];
  if (tab === "budget") return ["fin", "salesCore"];
  if (tab === "oi" || tab === "rebate") return ["fin"];
  if (tab === "supplier") return ["payables"];
  if (tab === "currentstock") return ["currentStock"];
  if (tab === "customerrebate") return ["customerRebate"];
  if (tab === "salesexpense") return ["salesExpense"];
  if (tab === "ar") return ["ar"];
  if (tab === "ttd") return ["fleet", "salesCore"];
  if (tab === "fleet") return ["fleet"];
  return ["stockOps"];
}

function datasetsForCategory(categoryId: CategoryId): DataKey[] {
  if (categoryId === "sales") return ["salesCore"];
  if (categoryId === "finance") return ["fin", "customerRebate", "salesExpense"];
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
  else if (tab === "customerrebate" || tab === "salesexpense") void loadRebateExpenseTabs();
  else if (tab === "currentstock") void loadCurrentStockTab();
  else if (tab === "stock" || tab === "stockpos" || tab === "ar" || tab === "ttd" || tab === "fleet") {
    void loadOperationsTabs();
  }
}

function defaultPeriodBounds(months: string[], years: string[]): { from: number; to: number } {
  const to = Math.max(0, months.length - 1);
  const latestYear = years[years.length - 1];
  const ytdFrom = latestYear ? months.findIndex((m) => m.startsWith(`${latestYear}-`)) : -1;
  return { from: ytdFrom >= 0 ? ytdFrom : 0, to };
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
  const mountedRef = useRef(true);
  const loadedKeysRef = useRef(new Set<DataKey>());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
  const customerRebate = loaded.customerRebate ?? null;
  const salesExpense = loaded.salesExpense ?? null;
  const managerTargets = loaded.managerTargets ?? null;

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
      if (loadedKeysRef.current.has(key)) continue;
      const isRequired = required.includes(key);
      fetchDataset(key)
        .then((value) => {
          if (!mountedRef.current) return;
          loadedKeysRef.current.add(key);
          setLoaded((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
          if (key === "salesCore" && !rangeInitializedRef.current) {
            rangeInitializedRef.current = true;
            const core = value as SalesCoreData;
            const bounds = defaultPeriodBounds(core.months, core.years);
            setFilters((prev) => ({
              ...prev,
              from: bounds.from,
              to: bounds.to,
            }));
          }
        })
        .catch((err) => {
          if (!cancelled && mountedRef.current && isRequired) {
            setError(err instanceof Error ? err.message : "unknown error");
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [tab]);

  function resetFilters() {
    if (!sales) return;
    const bounds = defaultPeriodBounds(sales.months, sales.years);
    setFilters({
      from: bounds.from,
      to: bounds.to,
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
        {sales || other ? (
          <div className="v2td-sub">
            <span className="v2td-pill">
              <span className="v2td-dot" />
              Live DB connected
            </span>
            {sales && <span>Sales to {formatDmy(sales.lastDate)}</span>}
            {other?.arDate && <span>· AR {formatDmy(other.arDate)}</span>}
            {other?.stockDate && <span>· Stock {formatDmy(other.stockDate)}</span>}
          </div>
        ) : (
          <div className="v2td-sub">
            <span className="v2td-pill">
              <span className="v2td-dot loading" />
              Loading live data…
            </span>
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
          <Link href="/v2/pnl-trading">
            <span>P&amp;L</span>
          </Link>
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

      {!error && SALES_TABS.has(tab) && (
        sales ? (
          <FilterBar sales={sales} filters={filters} onChange={setFilters} onReset={resetFilters} />
        ) : (
          <FilterBarSkeleton />
        )
      )}

      {!tabReady && !error && (
        <main>
          <TabSkeleton tab={tab} />
        </main>
      )}

      {tabReady && (
        <main>
          <Suspense fallback={<TabSkeleton tab={tab} />}>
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
            {tab === "managers" && managerTargets && <ManagerTargetsTab data={managerTargets} />}
            {tab === "budget" && fin && sales && <BudgetTab fin={fin} sales={sales} />}
            {tab === "oi" && fin && <OtherIncomeTab fin={fin} />}
            {tab === "rebate" && fin && <RebatesTab fin={fin} />}
            {tab === "customerrebate" && customerRebate && <CustomerRebateTab data={customerRebate} />}
            {tab === "salesexpense" && salesExpense && <SalesExpenseTab data={salesExpense} />}
            {tab === "stock" && other && <StockAgeingTab other={other} />}
            {tab === "stockpos" && other && <StockPositionTab other={other} />}
            {tab === "currentstock" && currentStock && <CurrentStockTab data={currentStock} />}
            {tab === "ar" && other && <ArAgeingTab other={other} />}
            {tab === "ttd" && other && sales && <TtdTrucksTab other={other} sales={sales} />}
            {tab === "fleet" && other && <FleetOverviewTab other={other} />}
            {tab === "supplier" && payables && <SupplierPayablesTab payables={payables} />}
          </Suspense>
        </main>
      )}
    </div>
  );
}
