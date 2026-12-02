// Pure (no imports) so `node --test` can load it without the Next alias setup.
// Price differences reported on customer LPOs (purchase orders), grouped by product for the v2 price-differences page.

export type PriceDifferenceLine = {
  issueId: string;
  status: string; // "open" | "resolved" | "acknowledged"
  reportedAt: string; // ISO timestamp
  salesOrderNumber: string;
  productCode: string;
  productName: string;
  customerName: string;
  customerCode: string;
  lpoNumber: string;
  quantity: number; // units
  customerPrice: number | null; // price printed on the customer's LPO
  ourPrice: number | null; // price in our price list
};

export type PriceDifferenceRow = PriceDifferenceLine & {
  difference: number; // customerPrice - ourPrice: negative when the customer pays less than our price
  impact: number; // QAR: |difference| x quantity
};

export type ProductGroup = {
  productCode: string;
  productName: string;
  rows: PriceDifferenceRow[];
  customers: number;
  impact: number;
  quantity: number;
};

const roundMoney = (value: number) => Math.round(value * 100) / 100;

/** A line with a missing price has nothing to compare, so it has no row. */
export function toRow(line: PriceDifferenceLine): PriceDifferenceRow | null {
  if (line.customerPrice === null || line.ourPrice === null) return null;
  const difference = roundMoney(line.customerPrice - line.ourPrice);
  return { ...line, difference, impact: roundMoney(Math.abs(difference) * line.quantity) };
}

/** Rows grouped per product (biggest QAR impact first); inside a product, biggest impact first, then newest. `search` matches product, customer, customer code, LPO or sales order. */
export function groupByProduct(lines: PriceDifferenceLine[], search = ""): ProductGroup[] {
  const needle = search.trim().toLowerCase();
  const groups = new Map<string, ProductGroup>();
  for (const line of lines) {
    const row = toRow(line);
    if (!row) continue;
    const haystack = `${row.productCode} ${row.productName} ${row.customerName} ${row.customerCode} ${row.lpoNumber} ${row.salesOrderNumber}`.toLowerCase();
    if (needle && !haystack.includes(needle)) continue;
    const key = row.productCode || row.productName;
    const group = groups.get(key) ?? { productCode: row.productCode, productName: row.productName, rows: [], customers: 0, impact: 0, quantity: 0 };
    group.rows.push(row);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    group.rows.sort((a, b) => b.impact - a.impact || b.reportedAt.localeCompare(a.reportedAt));
    group.customers = new Set(group.rows.map((row) => row.customerCode || row.customerName)).size;
    group.impact = roundMoney(group.rows.reduce((total, row) => total + row.impact, 0));
    group.quantity = group.rows.reduce((total, row) => total + row.quantity, 0);
  }
  return [...groups.values()].sort((a, b) => b.impact - a.impact || a.productName.localeCompare(b.productName));
}

export function totals(groups: ProductGroup[]) {
  const rows = groups.flatMap((group) => group.rows);
  return {
    products: groups.length,
    lines: rows.length,
    customers: new Set(rows.map((row) => row.customerCode || row.customerName)).size,
    impact: roundMoney(rows.reduce((total, row) => total + row.impact, 0)),
  };
}
