import type { ManagerTracking } from "@/lib/manager-tracking";

export type SalesCubeRow = number[];

export interface SalesData {
  lastDate: string;
  drivers: string[];
  k9: SalesCubeRow[];
  partial: number[];
  months: string[];
  years: string[];
  qtyMonths: number[];
  retMonths: number[];
  dims: {
    op: string[];
    ch: string[];
    st: string[];
    it: string[];
    brand: string[];
  };
  rgs: string[];
  k1: SalesCubeRow[];
  items: [string, string, number, number, string][];
  k2: SalesCubeRow[];
  custs: [string, string, string, number][];
  k3: SalesCubeRow[];
  smen: [string, string][];
  k4: SalesCubeRow[];
  k5: SalesCubeRow[];
  k5b: SalesCubeRow[];
  k7: SalesCubeRow[];
  rdl: [string, number][];
  k6: SalesCubeRow[];
  k8: SalesCubeRow[];
}

export type StockAgeingRow = [
  string, // 0: section
  string, // 1: item code
  string, // 2: description
  string, // 3: brand
  string, // 4: pack
  string, // 5: category
  string, // 6: location
  number, // 7: cartons
  number, // 8: outers
  number, // 9: pcs
  number | null, // 10: total pcs
  number | null, // 11: cost value
  number, // 12: estimated flag (0/1)
  string | null, // 13: expiry date YYYY-MM-DD
  number, // 14: days remaining
  string, // 15: remarks
  number, // 16: avg daily sales (pcs)
  string, // 17: parent code
];

export interface StockAgeingSnapshot {
  date: string;
  source?: "database" | "json";
  rows: StockAgeingRow[];
}

export type StockPositionRow = [
  string, // 0: item code
  string, // 1: description
  string, // 2: brand
  string, // 3: company / department
  string, // 4: item type
  string, // 5: parent code
  string, // 6: parent description
  number, // 7: current qty
  number, // 8: allocated qty
  number, // 9: stock value
  number, // 10: avg daily sales (pcs)
];

export type ArRow = [
  string, // 0: account code
  string, // 1: customer name
  string, // 2: group
  string, // 3: salesman
  string, // 4: team lead
  string, // 5: accountant
  string, // 6: stop status
  string, // 7: dispute flag
  number, // 8: credit limit
  number, // 9: limit days
  number, // 10: pdc
  string, // 11: doc date
  string, // 12: due date
  number, // 13: delayed days
  string, // 14: doc no
  number, // 15: balance
  number, // 16: is legal (0/1)
  string, // 17: legal party
  string, // 18: legal basis
];

export type FleetRow = [
  string, // 0: vehicle no
  string | null, // 1: status
  string | null, // 2: model
  string | null, // 3: category
  string | null, // 4: type
  string | null, // 5: ton text
  number | null, // 6: ton numeric
  string | null, // 7: box size
  string | null, // 8: fuel tank
  string | null, // 9: purpose
  string | null, // 10: division
  string | null, // 11: current user
  string | null, // 12: supervision
  string | null, // 13: reg expiry
  string | null, // 14: ins expiry
  string | null, // 15: reg date
  number | null, // 16: model year
  string | null, // 17: mun sticker expiry
  string | null, // 18: traf sticker expiry
  string | null, // 19: woqod
  string | null, // 20: tail lift
  string | null, // 21: gps
  string | null, // 22: chiller brand
  string | null, // 23: amc
  string | null, // 24: sticker
];

export type TtdRow = [
  number, // 0: sn
  string, // 1: truck no
  number | string, // 2: emp no
  string, // 3: driver name
  string, // 4: model
  string, // 5: type
  string, // 6: remark
];

export interface FleetExpenseSummary {
  total: number;
  fuel: number;
  maintenance: number;
  amc: number;
  insurance: number;
  legal: number;
}

export interface OtherData {
  ageing: StockAgeingSnapshot[];
  stock: StockPositionRow[];
  stockFile: string;
  stockDate: string;
  stockCover: string;
  ar: ArRow[];
  arFile: string;
  arDate: string;
  fleet: FleetRow[];
  fleetFile: string;
  fleetDate: string;
  fleetExpenses?: Record<string, FleetExpenseSummary>;
  fleetExpensesYear?: number;
  ttd: TtdRow[];
  ttdFile: string;
  sources?: {
    ar: "database" | "json";
    stock: "database" | "json";
    ageing: "database" | "hybrid" | "json";
    fleet: "hybrid" | "json";
    ttd: "hybrid" | "json";
  };
}

export interface BrandBudgetEntry {
  b: string;
  mgr: string;
  s: number[];
  c: number[];
}

export interface OtherIncomeBudgetEntry {
  b: string;
  sup: string;
  det: string;
  acct: string;
  m: number[];
}

export interface CurrentMonthSummary {
  month: string; // YYYY-MM
  lastDate: string; // YYYY-MM-DD
  netSales: number;
  cost: number;
  dmgExpReturns: number;
  budget: number;
  prevMonthSales: number;
  lastYearSameDaysSales: number;
  lastYearFullMonthSales: number;
  byBrand?: Record<string, number>;
  source: "database" | "json";
}

export interface FinData {
  br: string[];
  brandBudget: BrandBudgetEntry[];
  oib: OtherIncomeBudgetEntry[];
  oi: [number, number, string, string, number][];
  oiRows: [string, string, string, string, string, string, string, number][];
  act: [number, number, string, number, number, number][];
  grpSales: [number, string, number, number][];
  rebate: [number, string, string, string, number, number, number][];
  other: string;
  budFile: string;
  oiFile: string;
  rebFiles: string[];
  oiLast: string;
  currentMonth?: CurrentMonthSummary;
  sources?: {
    brandBudget: "database" | "hybrid" | "json";
    act: "database" | "json";
    grpSales: "database" | "json";
    oi: "json";
    rebate: "json";
  };
}

export interface SupplierPayableRow {
  accountNo: string;
  name: string;
  days1To30: number;
  days31To60: number;
  days61To90: number;
  days91To120: number;
  days121To180: number;
  days181To360: number;
  overOneYear: number;
  total: number;
}

export interface ManagerTargetsData {
  period: string; // first day of the month, YYYY-MM-DD
  tracking: ManagerTracking;
}

export interface SupplierPayablesSnapshot {
  asOf: string;
  rows: SupplierPayableRow[];
}

export interface SupplierPayablesData {
  source: "database" | "json";
  asOf: string | null;
  snapshots: SupplierPayablesSnapshot[];
}

export type TabId =
  | "overview"
  | "brand"
  | "item"
  | "cust"
  | "sman"
  | "ret"
  | "alert"
  | "dts"
  | "managers"
  | "budget"
  | "oi"
  | "rebate"
  | "stock"
  | "stockpos"
  | "currentstock"
  | "ar"
  | "ttd"
  | "fleet"
  | "supplier"
  | "customerrebate"
  | "salesexpense";

export interface GlobalFilters {
  from: number;
  to: number;
  op: number;
  ch: number;
  st: number;
  it: number;
  brand: number;
}
