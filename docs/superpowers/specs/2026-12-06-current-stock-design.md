# Current Stock tab (v2 Trading & Distribution) — design

Status: approved by the owner on 2026-12-06 (short design, small change).

## Intent
Leadership and operations want a live current-stock view inside Inventory on the v2 Trading & Distribution dashboard. Stock Position today is fed from uploaded snapshots (`app.stock_snapshots`), so it is only as fresh as the last import.

## Source
`public.item_stock_alloc` in `oracle_db` (read-only). One row per item per location: `brand`, `parent_item_code`, `parent_item_desc`, `item_code`, `item_desc`, `type_of_item`, `location_code`, `location_name`, `dept_code`, `balance_qty`. No cost, value or separate allocated quantity.

## Goals
- New tab "Current Stock" in the Inventory group, beside Stock Position (kept until numbers are compared).
- Filters: brand, location, department, item type. Item table has the dashboard's own search box.
- KPIs: units on hand, items with stock, locations, items with a negative balance.
- Two tables: by item (brand, parent, item, type, total qty) and by location (qty, item count), both following the filters.

## Non-goals
QAR value, sales cover, ageing, unit conversion (quantities shown exactly as stored), writing to any database.

## Approaches
1. **Live read-only connection to `oracle_db`, own dataset (chosen).** Same pattern as `price-differences` (`PO_DB_*`), with `ORACLE_DB_*` settings in `.env.local`; cached for minutes.
2. Copy the table into `one_transind`: needs a schema change and a sync job; only if live reads prove too slow.
3. Extend Stock Position: that tab is built around value and sales cover, which this table lacks.

## Decisions
- Pure grouping/filter code in `lib/current-stock.ts` with a test, so `npm test` covers it.
- Server loader `lib/oracle-stock.ts`; served as `/v2/data/current-stock.json` behind the existing `trading` guard.
- Branch: `feature/current-stock-report`.
