import type { TabId } from "./types";

export type CategoryId = "sales" | "finance" | "inventory" | "ar_ap" | "fleet";

export interface NavCategory {
  id: CategoryId;
  label: string;
  tabs: [TabId, string][];
}

export const NAV_CATEGORIES: NavCategory[] = [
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
      ["managers", "Manager Targets"],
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
      ["customerrebate", "Customer Rebates"],
      ["salesexpense", "Sales Expenses"],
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

export const SALES_TABS = new Set<TabId>(["overview", "brand", "item", "cust", "sman", "ret", "alert", "dts"]);
