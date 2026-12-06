// Pure (no imports) so `node --test` can load it without the Next alias setup.
// Current stock per item and location (public.item_stock_alloc in oracle_db), grouped for the v2 Current Stock tab.

export type StockLine = {
  brand: string;
  parentItemCode: string;
  parentItemDescription: string;
  itemCode: string;
  itemDescription: string;
  itemType: string;
  locationCode: string;
  locationName: string;
  departmentCode: string;
  balanceQuantity: number; // units, exactly as stored (no conversion); negative means more issued than received
};

export type CurrentStockData = {
  loadedAt: string; // ISO timestamp of the read; the table has no stock date
  lines: StockLine[];
};

export type StockFilter = { brand: string; locationCode: string; departmentCode: string; itemType: string }; // "" means all

export const NO_STOCK_FILTER: StockFilter = { brand: "", locationCode: "", departmentCode: "", itemType: "" };

export type ItemStock = Pick<StockLine, "itemCode" | "itemDescription" | "brand" | "parentItemCode" | "parentItemDescription" | "itemType"> & {
  quantity: number;
  locations: number; // locations holding a non-zero balance
};

export type LocationStock = { locationCode: string; locationName: string; quantity: number; items: number };

export function filterStock(lines: StockLine[], filter: StockFilter): StockLine[] {
  return lines.filter(
    (line) =>
      (!filter.brand || line.brand === filter.brand) &&
      (!filter.locationCode || line.locationCode === filter.locationCode) &&
      (!filter.departmentCode || line.departmentCode === filter.departmentCode) &&
      (!filter.itemType || line.itemType === filter.itemType),
  );
}

const distinctSorted = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** The values each filter dropdown offers. */
export function filterOptions(lines: StockLine[]) {
  const locationNames = new Map<string, string>();
  for (const line of lines) if (line.locationCode) locationNames.set(line.locationCode, line.locationName);
  return {
    brands: distinctSorted(lines.map((line) => line.brand)),
    departments: distinctSorted(lines.map((line) => line.departmentCode)),
    itemTypes: distinctSorted(lines.map((line) => line.itemType)),
    locations: [...locationNames].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** One row per item code, quantity summed over the given lines, biggest quantity first. */
export function groupByItem(lines: StockLine[]): ItemStock[] {
  const byItem = new Map<string, ItemStock>();
  for (const line of lines) {
    const row = byItem.get(line.itemCode) ?? {
      itemCode: line.itemCode, itemDescription: line.itemDescription, brand: line.brand, parentItemCode: line.parentItemCode,
      parentItemDescription: line.parentItemDescription, itemType: line.itemType, quantity: 0, locations: 0,
    };
    row.quantity += line.balanceQuantity;
    if (line.balanceQuantity !== 0) row.locations += 1;
    byItem.set(line.itemCode, row);
  }
  return [...byItem.values()].sort((a, b) => b.quantity - a.quantity);
}

/** One row per location, quantity summed, with the number of distinct items that have a non-zero balance there. */
export function groupByLocation(lines: StockLine[]): LocationStock[] {
  const byLocation = new Map<string, LocationStock & { itemCodes: Set<string> }>();
  for (const line of lines) {
    const row = byLocation.get(line.locationCode) ?? { locationCode: line.locationCode, locationName: line.locationName, quantity: 0, items: 0, itemCodes: new Set<string>() };
    row.quantity += line.balanceQuantity;
    if (line.balanceQuantity !== 0) row.itemCodes.add(line.itemCode);
    row.items = row.itemCodes.size;
    byLocation.set(line.locationCode, row);
  }
  return [...byLocation.values()]
    .map(({ itemCodes: _itemCodes, ...row }) => row)
    .sort((a, b) => b.quantity - a.quantity);
}

/** Headline numbers: units on hand, items with stock (total above zero), locations, and items whose total is negative. */
export function summarize(items: ItemStock[], locations: LocationStock[]) {
  return {
    units: items.reduce((sum, item) => sum + item.quantity, 0),
    itemsWithStock: items.filter((item) => item.quantity > 0).length,
    locations: locations.length,
    negativeItems: items.filter((item) => item.quantity < 0).length,
  };
}
