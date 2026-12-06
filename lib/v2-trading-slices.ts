// Pure (no runtime imports) so `node --test` can load it without Next alias setup.
// Splits the large v2 Trading & Distribution datasets (sales.json and other.json) into tab-sized slices
// and reassembles them on the client without changing any tab component's data contract.

import type {
  ArRow,
  FleetExpenseSummary,
  FleetRow,
  OtherData,
  SalesData,
  StockAgeingSnapshot,
  StockPositionRow,
  TtdRow,
} from "../app/v2/trading-distribution/_lib/types";

export type SalesCoreData = Pick<
  SalesData,
  "lastDate" | "drivers" | "k9" | "partial" | "months" | "years" | "qtyMonths" | "retMonths" | "dims" | "rgs" | "k1"
>;

export type SalesItemsData = Pick<SalesData, "items" | "k2">;
export type SalesCustomersData = Pick<SalesData, "custs" | "k3">;
export type SalesSalesmenData = Pick<SalesData, "smen" | "k4" | "k5" | "k5b" | "k7" | "items" | "custs">;
export type SalesReturnsData = Pick<SalesData, "rdl" | "k6" | "k8">;

export interface SalesSliceParts {
  core: SalesCoreData | null;
  items: SalesItemsData | null;
  customers: SalesCustomersData | null;
  salesmen: SalesSalesmenData | null;
  returns: SalesReturnsData | null;
}

export interface StockOperationsData {
  ageing: StockAgeingSnapshot[];
  stock: StockPositionRow[];
  stockFile: string;
  stockDate: string;
  stockCover: string;
  sources?: {
    stock: "database" | "json";
    ageing: "database" | "hybrid" | "json";
  };
}

export interface FleetOperationsData {
  fleet: FleetRow[];
  fleetFile: string;
  fleetDate: string;
  fleetExpenses?: Record<string, FleetExpenseSummary>;
  fleetExpensesYear?: number;
  ttd: TtdRow[];
  ttdFile: string;
  sources?: {
    fleet: "hybrid" | "json";
    ttd: "hybrid" | "json";
  };
}

export interface ArAgeingData {
  ar: ArRow[];
  arFile: string;
  arDate: string;
  sources?: {
    ar: "database" | "json";
  };
}

export interface OtherSliceParts {
  stock: StockOperationsData | null;
  fleet: FleetOperationsData | null;
  ar: ArAgeingData | null;
}

export function extractSalesCore(sales: SalesData): SalesCoreData {
  return {
    lastDate: sales.lastDate,
    drivers: sales.drivers,
    k9: sales.k9,
    partial: sales.partial,
    months: sales.months,
    years: sales.years,
    qtyMonths: sales.qtyMonths,
    retMonths: sales.retMonths,
    dims: sales.dims,
    rgs: sales.rgs,
    k1: sales.k1,
  };
}

export function extractSalesItems(sales: SalesData): SalesItemsData {
  return {
    items: sales.items,
    k2: sales.k2,
  };
}

export function extractSalesCustomers(sales: SalesData): SalesCustomersData {
  return {
    custs: sales.custs,
    k3: sales.k3,
  };
}

export function extractSalesSalesmen(sales: SalesData): SalesSalesmenData {
  return {
    smen: sales.smen,
    k4: sales.k4,
    k5: sales.k5,
    k5b: sales.k5b,
    k7: sales.k7,
    items: sales.items,
    custs: sales.custs,
  };
}

export function extractSalesReturns(sales: SalesData): SalesReturnsData {
  return {
    rdl: sales.rdl,
    k6: sales.k6,
    k8: sales.k8,
  };
}

/** Merges loaded sales slices into a SalesData shape; unloaded detail arrays stay empty until their tab requests them. */
export function mergeSalesSlices(parts: SalesSliceParts): SalesData | null {
  if (!parts.core) return null;
  return {
    ...parts.core,
    items: parts.items?.items ?? parts.salesmen?.items ?? [],
    k2: parts.items?.k2 ?? [],
    custs: parts.customers?.custs ?? parts.salesmen?.custs ?? [],
    k3: parts.customers?.k3 ?? [],
    smen: parts.salesmen?.smen ?? [],
    k4: parts.salesmen?.k4 ?? [],
    k5: parts.salesmen?.k5 ?? [],
    k5b: parts.salesmen?.k5b ?? [],
    k7: parts.salesmen?.k7 ?? [],
    rdl: parts.returns?.rdl ?? [],
    k6: parts.returns?.k6 ?? [],
    k8: parts.returns?.k8 ?? [],
  };
}

/** Merges loaded stock, fleet, and AR slices into an OtherData shape; returns null when nothing is loaded yet. */
export function mergeOtherSlices(parts: OtherSliceParts): OtherData | null {
  if (!parts.stock && !parts.fleet && !parts.ar) return null;
  return {
    ageing: parts.stock?.ageing ?? [],
    stock: parts.stock?.stock ?? [],
    stockFile: parts.stock?.stockFile ?? "",
    stockDate: parts.stock?.stockDate ?? "",
    stockCover: parts.stock?.stockCover ?? "",
    ar: parts.ar?.ar ?? [],
    arFile: parts.ar?.arFile ?? "",
    arDate: parts.ar?.arDate ?? "",
    fleet: parts.fleet?.fleet ?? [],
    fleetFile: parts.fleet?.fleetFile ?? "",
    fleetDate: parts.fleet?.fleetDate ?? "",
    fleetExpenses: parts.fleet?.fleetExpenses,
    fleetExpensesYear: parts.fleet?.fleetExpensesYear,
    ttd: parts.fleet?.ttd ?? [],
    ttdFile: parts.fleet?.ttdFile ?? "",
    sources: {
      ar: parts.ar?.sources?.ar ?? "json",
      stock: parts.stock?.sources?.stock ?? "json",
      ageing: parts.stock?.sources?.ageing ?? "json",
      fleet: parts.fleet?.sources?.fleet ?? "json",
      ttd: parts.fleet?.sources?.ttd ?? "json",
    },
  };
}

const stripWeakPrefix = (tag: string) => tag.trim().replace(/^W\//i, "");

/** Matches an HTTP If-None-Match header against an entity tag, supporting weak tags, comma lists, and "*". */
export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch || !etag) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === "*") return true;
  const target = stripWeakPrefix(etag);
  return trimmed.split(",").some((candidate) => stripWeakPrefix(candidate) === target);
}
