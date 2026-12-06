"use client";

import { useMemo, useState } from "react";
import {
  NO_STOCK_FILTER,
  filterOptions,
  filterStock,
  groupByItem,
  groupByLocation,
  summarize,
  type CurrentStockData,
  type StockFilter,
} from "@/lib/current-stock";
import { formatCompact, formatNumber } from "../../_lib/format";
import { DataTable } from "../DataTable";
import { KpiGrid } from "../KpiGrid";

export function CurrentStockTab({ data }: { data: CurrentStockData }) {
  const [filter, setFilter] = useState<StockFilter>(NO_STOCK_FILTER);
  const options = useMemo(() => filterOptions(data.lines), [data.lines]);
  const filteredLines = useMemo(() => filterStock(data.lines, filter), [data.lines, filter]);
  const items = useMemo(() => groupByItem(filteredLines), [filteredLines]);
  const locations = useMemo(() => groupByLocation(filteredLines), [filteredLines]);
  const totals = useMemo(() => summarize(items, locations), [items, locations]);
  const loadedAt = new Date(data.loadedAt).toLocaleString("en-GB", { timeZone: "Asia/Qatar" });

  const pick = (field: keyof StockFilter) => (event: React.ChangeEvent<HTMLSelectElement>) =>
    setFilter((previous) => ({ ...previous, [field]: event.target.value }));

  return (
    <div>
      <div className="note">
        <b>Current stock</b>: live from the ERP stock table (item_stock_alloc), read {loadedAt}. Quantities are shown exactly as stored (units); this table has no cost, so there is no QAR value.
      </div>
      <div className="ctl">
        <label>
          Brand
          <select value={filter.brand} onChange={pick("brand")}>
            <option value="">All</option>
            {options.brands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
          </select>
        </label>
        <label>
          Location
          <select value={filter.locationCode} onChange={pick("locationCode")}>
            <option value="">All</option>
            {options.locations.map((location) => <option key={location.code} value={location.code}>{location.name || location.code}</option>)}
          </select>
        </label>
        <label>
          Department
          <select value={filter.departmentCode} onChange={pick("departmentCode")}>
            <option value="">All</option>
            {options.departments.map((department) => <option key={department} value={department}>{department}</option>)}
          </select>
        </label>
        <label>
          Item type
          <select value={filter.itemType} onChange={pick("itemType")}>
            <option value="">All</option>
            {options.itemTypes.map((itemType) => <option key={itemType} value={itemType}>{itemType}</option>)}
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Units on hand", value: formatCompact(totals.units), sub: formatNumber(totals.units) },
          { label: "Items with stock", value: formatNumber(totals.itemsWithStock), sub: `${formatNumber(items.length)} item codes in view` },
          { label: "Locations", value: formatNumber(totals.locations) },
          { label: "Negative balance items", value: formatNumber(totals.negativeItems), sub: "total below zero", tone: totals.negativeItems ? "neg" : "" },
        ]}
      />

      <div className="grid">
        <div className="card">
          <h3>Stock by item</h3>
          <DataTable
            columns={(n) => [
              { header: "Item code", left: true, value: (x) => x.itemCode },
              { header: "Description", left: true, value: (x) => x.itemDescription },
              { header: "Brand", left: true, value: (x) => x.brand },
              { header: "Parent item", left: true, value: (x) => x.parentItemCode, render: (x) => `${x.parentItemCode} ${x.parentItemDescription}`.trim() },
              { header: "Type", left: true, value: (x) => x.itemType },
              n("Qty", (x) => x.quantity),
              n("Locations", (x) => x.locations),
            ]}
            rows={items}
            rowKey={(x) => x.itemCode}
            searchText={(x) => `${x.itemCode} ${x.itemDescription} ${x.brand} ${x.parentItemCode} ${x.parentItemDescription}`}
            defaultSortCol={5}
            maxHeight="560px"
          />
        </div>
        <div className="card">
          <h3>Stock by location</h3>
          <DataTable
            columns={(n) => [
              { header: "Location", left: true, value: (x) => x.locationName || x.locationCode },
              n("Qty", (x) => x.quantity),
              n("Items", (x) => x.items),
            ]}
            rows={locations}
            rowKey={(x) => x.locationCode}
            searchable={false}
            defaultSortCol={1}
            maxHeight="560px"
          />
        </div>
      </div>
    </div>
  );
}
