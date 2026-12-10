import Link from "next/link";
import { NAV_CATEGORIES } from "../_lib/nav";
import type { TabId } from "../_lib/types";
import "./trading-distribution.css";

interface TabSkeletonSpec {
  note: string;
  localFilters?: [string, string][];
  curMonthTitle?: string;
  curMonthSub?: string;
  kpis: string[];
  wideChart?: { title: string; tall?: boolean; hasYearChips?: boolean };
  charts?: string[];
  tables: { title: string; columns: string[]; searchable?: boolean }[];
}

const BAR_HEIGHTS = [38, 62, 51, 78, 66, 88, 72, 92, 58, 81, 69, 46];
const TABLE_ROW_WIDTHS = ["74%", "58%", "82%", "64%", "70%", "52%"];

const TAB_SPECS: Record<TabId, TabSkeletonSpec> = {
  overview: {
    note: "Filters on this tab: month range, OP type, channel, sale type, item type, brand. Net sales = IN-OT + IN-DTS + CR.",
    curMonthTitle: "Current month — live",
    curMonthSub: "Loading live month-to-date figures from ERP…",
    kpis: [
      "Net sales",
      "Returns (Damaged + Expired)",
      "Return % (of net sales + returns)",
      "Cost of sales",
      "Gross profit",
      "vs Prior month / YoY",
    ],
    wideChart: { title: "Net sales by month — 3-year comparison", tall: true, hasYearChips: true },
    charts: ["Net sales by month & channel", "Operation type split"],
    tables: [],
  },
  brand: {
    note: "Filters on this tab: month range, OP type, channel, sale type, item type, brand.",
    kpis: ["Net sales", "Returns (Dmg+Exp)", "Return %", "Gross profit", "GP %"],
    charts: ["Top brands by net sales", "Brand return % vs sales"],
    tables: [
      {
        title: "Sales by brand",
        columns: ["Brand", "Net sales", "Returns (Dmg+Exp)", "Return %", "GP %", "Cost of sales", "Gross profit"],
        searchable: true,
      },
    ],
  },
  item: {
    note: "Filters on this tab: month range, OP type, item type, brand.",
    kpis: ["Net sales", "Active items", "Returns (Dmg+Exp)", "Return %", "GP %"],
    charts: ["Top items by net sales", "Top items by gross profit"],
    tables: [
      {
        title: "Sales by item",
        columns: ["Code", "Item", "Brand", "Net sales", "Returns (Dmg+Exp)", "Return %", "GP %"],
        searchable: true,
      },
    ],
  },
  cust: {
    note: "Filters on this tab: month range, OP type, channel.",
    kpis: ["Net sales", "Active customers", "Returns (Dmg+Exp)", "Return %", "GP %"],
    charts: ["Top customers by net sales", "Sales by customer group"],
    tables: [
      {
        title: "Sales by customer",
        columns: ["Code", "Customer", "Group", "Channel", "Net sales", "Return %", "GP %"],
        searchable: true,
      },
    ],
  },
  sman: {
    note: "Filters on this tab: month range, OP type.",
    kpis: ["Net sales", "Salesmen", "Returns (Dmg+Exp)", "Return %", "GP %"],
    charts: ["Top salesmen by net sales", "Return % by salesman"],
    tables: [
      {
        title: "Sales by salesman",
        columns: ["Code", "Salesman", "Net sales", "Returns (Dmg+Exp)", "Return %", "GP %", "Active customers"],
        searchable: true,
      },
    ],
  },
  dts: {
    note: "Filters on this tab: month range (fixed to DTS operation type).",
    kpis: ["DTS net sales", "DTS salesmen", "Returns (Dmg+Exp)", "Return %", "GP %"],
    charts: ["Top DTS salesmen by net sales", "DTS return % by salesman"],
    tables: [
      {
        title: "DTS salesman performance",
        columns: ["Code", "Salesman", "Net sales", "Returns (Dmg+Exp)", "Return %", "GP %", "Active customers"],
        searchable: true,
      },
    ],
  },
  ret: {
    note: "Filters on this tab: month range, OP type, channel, item type, brand.",
    kpis: ["Returns (Damaged + Expired)", "Return %", "Damaged", "Expired"],
    charts: ["Returns by month", "Returns by reason"],
    tables: [
      {
        title: "Returns by item",
        columns: ["Code", "Item", "Brand", "Returns", "Net sales", "Return %"],
        searchable: true,
      },
    ],
  },
  alert: {
    note: "Filters on this tab: month range, OP type, channel, item type, brand.",
    kpis: ["High-return item-customer pairs", "Total return value", "Affected items", "Affected customers"],
    tables: [
      {
        title: "Return alerts — item × customer pairs",
        columns: ["Item", "Brand", "Customer", "Returns", "Return qty"],
        searchable: true,
      },
    ],
  },
  budget: {
    note: "2026 budget vs actual sales, cost, and other income received.",
    localFilters: [
      ["Period", "YTD"],
      ["Manager", "All managers"],
      ["Brand", "All brands"],
    ],
    kpis: [
      "Sales — actual vs budget",
      "Cost of sales — actual vs budget",
      "Gross profit",
      "GP + other income (actual)",
    ],
    charts: ["Monthly sales — budget vs actual", "Sales achievement by brand"],
    tables: [
      {
        title: "Brand budget vs actual",
        columns: ["Brand", "Manager", "Sales budget", "Sales actual", "Achievement %", "GP %"],
        searchable: true,
      },
    ],
  },
  oi: {
    note: "Other income vouchers and budget comparison by brand.",
    localFilters: [
      ["Year", "2026"],
      ["Brand", "All brands"],
      ["Category", "All categories"],
    ],
    kpis: ["Other income received", "% of net sales", "GP % → GP + other income %", "Vouchers"],
    charts: ["Other income by month", "Top brands by other income"],
    tables: [
      {
        title: "By brand — other income vs sales",
        columns: ["Brand", "Other income", "Net sales", "OI % of sales", "GP %", "GP + OI %"],
        searchable: true,
      },
    ],
  },
  rebate: {
    note: "Customer group rebates and programs vs net sales.",
    localFilters: [
      ["Year", "2026"],
      ["Group", "All groups"],
    ],
    kpis: ["Total rebates", "Rebate % of net sales", "Groups on rebate", "Program incentives"],
    charts: ["Rebates by customer group", "Rebate % by group"],
    tables: [
      {
        title: "Rebates by customer group",
        columns: ["Group", "Net sales", "Rebate", "Program", "Total", "% of net sales"],
        searchable: true,
      },
    ],
  },
  customerrebate: {
    note: "Customerwise sales rebate and progressive rebate for the uploaded period.",
    localFilters: [["Period", "Latest period"]],
    kpis: ["Sale value", "Rebate", "Progressive rebate", "Total rebate", "Customer groups"],
    charts: ["Top 15 customer groups by total rebate"],
    tables: [
      {
        title: "Rebate pivot",
        columns: ["Customer group", "Sale value", "Rebate", "Progressive rebate", "Total rebate"],
      },
    ],
  },
  salesexpense: {
    note: "Sales expenses by customer or ledger type, split by document code.",
    localFilters: [
      ["Month", "Latest month"],
      ["Breakdown", "By customer"],
    ],
    kpis: ["Total sales expenses", "Document LF", "Document DS", "Document DP", "Document SD"],
    charts: ["Top 15 customers by expense"],
    tables: [
      {
        title: "Expense pivot",
        columns: ["Customer", "LF", "DS", "DP", "SD", "Total"],
      },
    ],
  },
  stock: {
    note: "Stock ageing and expiry risk calculated against 90-day average daily sales.",
    localFilters: [
      ["Snapshot", "Latest snapshot"],
      ["Section", "All sections"],
      ["Brand", "All brands"],
      ["Expiry bucket", "All buckets"],
      ["Remarks", "All"],
    ],
    kpis: ["Total stock cost", "At-risk value", "Expired value", "Est. unsold at expiry"],
    charts: ["Stock value by expiry bucket", "At-risk stock by brand"],
    tables: [
      {
        title: "Stock ageing lines",
        columns: ["Item", "Brand", "Location", "Total pcs", "Cost value", "Expiry", "Days left", "Risk"],
        searchable: true,
      },
    ],
  },
  stockpos: {
    note: "Stock position and sales cover days (parent and child promotion codes linked).",
    localFilters: [
      ["Company", "All companies"],
      ["Brand", "All brands"],
      ["Item type", "All types"],
      ["Cover status", "All statuses"],
    ],
    kpis: ["Total stock value", "Current qty", "No recent sales (linked)", "Items"],
    charts: ["Stock value by cover status", "Top brands by stock value"],
    tables: [
      {
        title: "Stock position by parent item",
        columns: ["Code", "Description", "Brand", "Current qty", "Stock value", "Avg daily sales", "Cover days"],
        searchable: true,
      },
    ],
  },
  managers: {
    note: "Manager targets: this month's target against ERP sales so far.",
    kpis: ["Target", "Sales", "Achieved %", "Balance"],
    tables: [
      {
        title: "Manager targets",
        columns: ["Manager", "Target", "Sales", "%", "Balance", "Daily balance required", "Projected %"],
      },
    ],
  },
  currentstock: {
    note: "Current stock: live from the ERP stock table (item_stock_alloc). Quantities are shown in units.",
    localFilters: [
      ["Brand", "All"],
      ["Location", "All"],
      ["Department", "All"],
      ["Item type", "All"],
    ],
    kpis: ["Units on hand", "Items with stock", "Locations", "Negative balance items"],
    tables: [
      {
        title: "Stock by item",
        columns: ["Item code", "Description", "Brand", "Parent item", "Type", "Qty", "Locations"],
        searchable: true,
      },
      {
        title: "Stock by location",
        columns: ["Location", "Qty", "Items"],
      },
    ],
  },
  ar: {
    note: "Live customer receivables ageing from ERP outstanding invoices.",
    localFilters: [
      ["Salesman", "All salesmen"],
      ["Accountant", "All accountants"],
      ["Group", "All groups"],
      ["Stop credit", "All"],
      ["Legal", "All"],
    ],
    kpis: ["Total outstanding", "Overdue", "90+ days", "PDC", "Legal cases"],
    charts: ["Receivables by ageing bucket", "Top customer groups by balance"],
    tables: [
      {
        title: "Outstanding by customer",
        columns: ["Code", "Customer", "Group", "Salesman", "Balance", "Overdue", "90+ days"],
        searchable: true,
      },
    ],
  },
  supplier: {
    note: "Supplier payables ageing by snapshot date.",
    localFilters: [["Snapshot", "Latest snapshot"]],
    kpis: ["Total payables", "1–30 days", "91–180 days", "Over 1 year"],
    charts: ["Payables by ageing bucket", "Top suppliers by balance"],
    tables: [
      {
        title: "Supplier ageing",
        columns: ["Account", "Supplier", "1–30d", "31–60d", "61–90d", "91–180d", "Over 1 yr", "Total"],
        searchable: true,
      },
    ],
  },
  ttd: {
    note: "TTD delivery truck fleet matched with delivered net sales by driver.",
    localFilters: [
      ["From", "Start"],
      ["To", "Latest"],
      ["Group", "All"],
      ["Type", "All"],
    ],
    kpis: ["Net sales delivered", "Invoices", "Active trucks", "Customers"],
    charts: ["Net sales delivered by truck / driver", "Monthly delivered sales"],
    tables: [
      {
        title: "Delivery trucks",
        columns: ["Truck", "Driver", "Model", "Type", "Net sales", "Invoices", "YTD expenses"],
        searchable: true,
      },
    ],
  },
  fleet: {
    note: "Fleet vehicles, document expiries, and YTD fleet expenses.",
    localFilters: [
      ["Status", "All"],
      ["Division", "All"],
      ["Category", "All"],
      ["Expiry", "All"],
    ],
    kpis: ["Total vehicles", "Active", "YTD fleet expenses", "Expiring documents"],
    charts: ["Vehicles by division", "Document expiry status"],
    tables: [
      {
        title: "Fleet register",
        columns: ["Vehicle no", "Status", "Model", "Division", "Reg expiry", "Ins expiry", "YTD expenses"],
        searchable: true,
      },
    ],
  },
};

function SkeletonKpiCards({ labels }: { labels: string[] }) {
  return (
    <div className="kpis">
      {labels.map((label) => (
        <div className="kpi" key={label}>
          <small>{label}</small>
          <span className="v2td-skel v2td-skel-kpi-val" />
          <span className="v2td-skel v2td-skel-kpi-sub" />
        </div>
      ))}
    </div>
  );
}

function SkeletonChartCard({
  title,
  tall = false,
  hasYearChips = false,
}: {
  title: string;
  tall?: boolean;
  hasYearChips?: boolean;
}) {
  return (
    <div className="card" style={tall ? { marginBottom: 14 } : undefined}>
      <h3>{title}</h3>
      {hasYearChips && (
        <div className="chips">
          <span className="v2td-skel" style={{ width: 84, height: 26, borderRadius: 999 }} />
          <span className="v2td-skel" style={{ width: 92, height: 26, borderRadius: 14 }} />
          <span className="v2td-skel" style={{ width: 92, height: 26, borderRadius: 14 }} />
          <span className="v2td-skel" style={{ width: 92, height: 26, borderRadius: 14 }} />
        </div>
      )}
      <div className={tall ? "ch tall" : "ch"}>
        <div className="v2td-skel-bars">
          {BAR_HEIGHTS.map((pct, idx) => (
            <span key={idx} className="v2td-skel" style={{ height: `${pct}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function SkeletonTableCard({
  title,
  columns,
  searchable = false,
}: {
  title: string;
  columns: string[];
  searchable?: boolean;
}) {
  return (
    <div className="card">
      <h3>{title}</h3>
      {searchable && <input className="srch v2td-skel-srch" placeholder="Search…" disabled readOnly />}
      <div className="tw">
        <table className="v2td-skel-table">
          <thead>
            <tr>
              {columns.map((col, idx) => (
                <th key={col} className={idx < 2 ? "l" : undefined}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TABLE_ROW_WIDTHS.map((width, rowIdx) => (
              <tr key={rowIdx}>
                {columns.map((col, colIdx) => (
                  <td key={col} className={colIdx < 2 ? "l" : undefined}>
                    <span
                      className="v2td-skel"
                      style={{
                        height: 12,
                        width: colIdx === 0 ? width : colIdx === 1 ? "80%" : "56%",
                        marginLeft: colIdx < 2 ? 0 : "auto",
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Static, labeled FilterBar shell shown immediately while sales-core.json is still loading. */
export function FilterBarSkeleton() {
  return (
    <div className="bar bar-loading" aria-busy="true" aria-label="Loading sales filters">
      <div className="bar-row">
        <div className="bar-presets" role="group" aria-label="Quick date ranges">
          <span className="bar-section-label">Period</span>
          {["All period", "YTD", "Last 12M", "Last 3M"].map((label, idx) => (
            <button key={label} type="button" className={`preset-btn ${idx === 0 ? "on" : ""}`} disabled>
              {label}
            </button>
          ))}
        </div>

        <div className="bar-range" aria-label="Custom month range">
          <select aria-label="From month" disabled defaultValue="">
            <option value="">Start</option>
          </select>
          <span className="arrow">→</span>
          <select aria-label="To month" disabled defaultValue="">
            <option value="">Latest</option>
          </select>
        </div>

        <div className="bar-actions">
          <button type="button" className="b" disabled>
            Reset
          </button>
        </div>
      </div>

      <div className="bar-filters">
        {[
          ["OP type", "All OP types"],
          ["Channel", "All channels"],
          ["Sale type", "All sale types"],
          ["Item type", "All item types"],
          ["Brand", "All brands"],
        ].map(([label, placeholder]) => (
          <div className="bar-field" key={label}>
            <span>{label}</span>
            <select disabled defaultValue="">
              <option value="">{placeholder}</option>
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Tab-specific loading skeleton that renders real headings, filters, and KPI labels while data loads. */
export function TabSkeleton({ tab }: { tab: TabId }) {
  const spec = TAB_SPECS[tab];
  const twoColTables = spec.tables.length > 1;

  return (
    <div aria-busy="true" aria-label={`Loading ${tab} view`}>
      <div className="note">{spec.note}</div>

      {spec.localFilters && (
        <div className="ctl ctl-loading">
          {spec.localFilters.map(([label, placeholder]) => (
            <label key={label}>
              {label}
              <select disabled defaultValue="">
                <option value="">{placeholder}</option>
              </select>
            </label>
          ))}
        </div>
      )}

      {spec.curMonthTitle ? (
        <div className="v2td-cur-month">
          <div className="v2td-cur-month-head">
            <div>
              <b>{spec.curMonthTitle}</b>
              {spec.curMonthSub && (
                <span className="note" style={{ margin: "0 0 0 8px" }}>
                  {spec.curMonthSub}
                </span>
              )}
            </div>
          </div>
          <SkeletonKpiCards labels={spec.kpis} />
        </div>
      ) : (
        <SkeletonKpiCards labels={spec.kpis} />
      )}

      {spec.wideChart && (
        <SkeletonChartCard
          title={spec.wideChart.title}
          tall={spec.wideChart.tall}
          hasYearChips={spec.wideChart.hasYearChips}
        />
      )}

      {spec.charts && spec.charts.length > 0 && (
        <div className="grid">
          {spec.charts.map((title) => (
            <SkeletonChartCard key={title} title={title} />
          ))}
        </div>
      )}

      {spec.tables.length > 0 &&
        (twoColTables ? (
          <div className="grid">
            {spec.tables.map((table) => (
              <SkeletonTableCard
                key={table.title}
                title={table.title}
                columns={table.columns}
                searchable={table.searchable}
              />
            ))}
          </div>
        ) : (
          spec.tables.map((table) => (
            <SkeletonTableCard
              key={table.title}
              title={table.title}
              columns={table.columns}
              searchable={table.searchable}
            />
          ))
        ))}
    </div>
  );
}

/** Full-page static App Shell fallback rendered immediately by page.tsx while the server checks auth. */
export function DashboardPageSkeleton() {
  const initialCategory = NAV_CATEGORIES[0];
  return (
    <div className="v2td" aria-busy="true" aria-label="Loading Trading & Distribution Dashboard">
      <header className="v2td-head">
        <div className="v2td-head-left">
          <Link href="/dashboard" className="v2td-back">
            ← One Transind
          </Link>
          <h1>Trading &amp; Distribution Dashboard</h1>
        </div>
        <div className="v2td-sub">
          <span className="v2td-pill">
            <span className="v2td-dot loading" />
            Connecting live DB…
          </span>
        </div>
      </header>

      <div className="v2td-nav-wrap">
        <nav className="v2td-catbar" aria-label="Dashboard categories">
          {NAV_CATEGORIES.map((cat, idx) => (
            <button key={cat.id} type="button" className={idx === 0 ? "on" : undefined} disabled>
              <span>{cat.label}</span>
              <span className="v2td-cat-count">{cat.tabs.length}</span>
            </button>
          ))}
        </nav>

        <nav className="v2td-subbar" aria-label={`${initialCategory.label} views`}>
          {initialCategory.tabs.map(([id, label], idx) => (
            <button key={id} type="button" className={idx === 0 ? "on" : undefined} disabled>
              {label}
            </button>
          ))}
        </nav>
      </div>

      <FilterBarSkeleton />

      <main>
        <TabSkeleton tab="overview" />
      </main>
    </div>
  );
}
