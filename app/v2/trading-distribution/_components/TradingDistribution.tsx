"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CurrentStockData } from "@/lib/current-stock";
import { formatDmy } from "../_lib/format";
import type { FinData, GlobalFilters, OtherData, SalesData, SupplierPayablesData, TabId } from "../_lib/types";
import { FilterBar } from "./FilterBar";
import { CurrentStockTab } from "./tabs/CurrentStockTab";
import { BudgetTab, OtherIncomeTab, RebatesTab, SupplierPayablesTab } from "./tabs/FinanceTabs";
import { ArAgeingTab, FleetOverviewTab, StockAgeingTab, StockPositionTab, TtdTrucksTab } from "./tabs/OperationsTabs";
import { BrandTab, CustomerTab, ItemTab, OverviewTab, ReturnAlertsTab, ReturnsTab, SalesmanTab } from "./tabs/SalesTabs";
import "./trading-distribution.css";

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

type DataKey = "sales" | "other" | "fin" | "payables" | "currentStock";

const DATA_URLS: Record<DataKey, string> = {
  sales: "/v2/data/sales.json",
  other: "/v2/data/other.json",
  fin: "/v2/data/fin.json",
  payables: "/v2/data/supplier-payables.json",
  currentStock: "/v2/data/current-stock.json",
};

interface DataTypeMap {
  sales: SalesData;
  other: OtherData;
  fin: FinData;
  payables: SupplierPayablesData;
  currentStock: CurrentStockData;
}

const inflightPromises = new Map<DataKey, Promise<unknown>>();

function fetchDataset<K extends DataKey>(key: K): Promise<DataTypeMap[K]> {
  const existing = inflightPromises.get(key) as Promise<DataTypeMap[K]> | undefined;
  if (existing) return existing;
  const promise = (async () => {
    const response = await fetch(DATA_URLS[key]);
    if (!response.ok) {
      const detail = response.status === 503 ? await response.text() : ""; // 503 carries a readable reason, e.g. a database that is not configured
      throw new Error(`${key}.json: HTTP ${response.status}${detail ? ` — ${detail}` : ""}`);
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
  if (SALES_TABS.has(tab)) return ["sales"];
  if (tab === "budget") return ["fin", "sales"];
  if (tab === "oi" || tab === "rebate") return ["fin"];
  if (tab === "supplier") return ["payables"];
  if (tab === "currentstock") return ["currentStock"];
  if (tab === "ttd") return ["other", "sales"];
  return ["other"];
}

function datasetsForCategory(categoryId: CategoryId): DataKey[] {
  if (categoryId === "sales") return ["sales"];
  if (categoryId === "finance") return ["fin"];
  if (categoryId === "ar_ap") return ["other", "payables"];
  return ["other"];
}

export function TradingDistribution() {
  const [sales, setSales] = useState<SalesData | null>(null);
  const [other, setOther] = useState<OtherData | null>(null);
  const [fin, setFin] = useState<FinData | null>(null);
  const [payables, setPayables] = useState<SupplierPayablesData | null>(null);
  const [currentStock, setCurrentStock] = useState<CurrentStockData | null>(null);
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
    for (const key of datasetsForCategory(categoryId)) {
      void fetchDataset(key).catch(() => undefined);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const needed = requiredDatasetsForTab(tab);

    if (needed.includes("sales") && !sales) {
      fetchDataset("sales")
        .then((loadedSales) => {
          if (cancelled) return;
          setSales(loadedSales);
          setFilters((prev) => ({
            ...prev,
            from: 0,
            to: Math.max(0, loadedSales.months.length - 1),
          }));
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : "unknown error");
        });
    }

    if ((needed.includes("fin") || tab === "overview" || tab === "brand") && !fin) {
      fetchDataset("fin")
        .then((loadedFin) => {
          if (!cancelled) setFin(loadedFin);
        })
        .catch((err) => {
          if (!cancelled && needed.includes("fin")) {
            setError(err instanceof Error ? err.message : "unknown error");
          }
        });
    }

    if (needed.includes("other") && !other) {
      fetchDataset("other")
        .then((loadedOther) => {
          if (!cancelled) setOther(loadedOther);
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "unknown error");
        });
    }

    if (needed.includes("payables") && !payables) {
      fetchDataset("payables")
        .then((loadedPayables) => {
          if (!cancelled) setPayables(loadedPayables);
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "unknown error");
        });
    }

    if (needed.includes("currentStock") && !currentStock) {
      fetchDataset("currentStock")
        .then((loadedStock) => {
          if (!cancelled) setCurrentStock(loadedStock);
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "unknown error");
        });
    }

    return () => {
      cancelled = true;
    };
  }, [tab, sales, fin, other, payables, currentStock]);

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

  const loadedMap: Record<DataKey, unknown> = { sales, other, fin, payables, currentStock };
  const tabReady = requiredDatasetsForTab(tab).every((key) => loadedMap[key] !== null);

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
          </main>
        </>
      )}
    </div>
  );
}
