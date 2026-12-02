import { fmt } from "@/lib/format";
import type { PriceDifferenceRow, ProductGroup } from "../_lib/price-differences";

const price = (value: number | null) => (value === null ? "–" : fmt(value, 2));

function DifferenceChip({ difference }: { difference: number }) {
  const lossForUs = difference < 0;
  return (
    <span className={`rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums ${lossForUs ? "bg-[var(--bad-bg)] text-[var(--bad)]" : "bg-[var(--good-bg)] text-[var(--good)]"}`}>
      {difference > 0 ? "+" : ""}{fmt(difference, 2)}
    </span>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <span className="whitespace-nowrap text-xs text-[var(--muted)]">
      {label} <b className="font-mono text-sm font-semibold tabular-nums text-[var(--ink)]">{value}</b>
    </span>
  );
}

function PriceRow({ row }: { row: PriceDifferenceRow }) {
  const reported = row.reportedAt.slice(5, 16).replace("T", " "); // "12-01 15:37"
  return (
    <li className="grid gap-x-4 gap-y-1 border-t border-[var(--line)] px-4 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-sm font-medium text-[var(--ink)]">{row.customerName || "Unknown customer"}</span>
          {row.status !== "open" && <span className="rounded bg-[var(--brand-soft)] px-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--brand)]">{row.status}</span>}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--muted)]">
          <span>Code <b className="font-mono font-medium text-[var(--text)]">{row.customerCode || "–"}</b></span>
          <span aria-hidden>·</span>
          <span>LPO <b className="font-mono font-medium text-[var(--text)]">{row.lpoNumber || "–"}</b></span>
          <span aria-hidden>·</span>
          <span>SO <span className="font-mono">{row.salesOrderNumber}</span></span>
          <span aria-hidden>·</span>
          <span className="font-mono">{reported}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:justify-end">
        <Figure label="LPO" value={price(row.customerPrice)} />
        <Figure label="Ours" value={price(row.ourPrice)} />
        <DifferenceChip difference={row.difference} />
        <Figure label="Qty" value={fmt(row.quantity)} />
        <span className="min-w-[4.5rem] text-right font-mono text-sm font-semibold tabular-nums text-[var(--ink)]">QAR {fmt(row.impact)}</span>
      </div>
    </li>
  );
}

export function ProductGroupCard({ group }: { group: ProductGroup }) {
  return (
    <section className="overflow-hidden rounded-[var(--r)] border border-[var(--line)] bg-[var(--panel)]">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-[var(--panel-2)] px-4 py-2.5">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-[var(--ink)]">{group.productName || "Unnamed product"}</h3>
          <p className="font-mono text-xs text-[var(--muted)]">{group.productCode || "no item code"}</p>
        </div>
        <p className="text-xs text-[var(--muted)]">
          {group.rows.length} {group.rows.length === 1 ? "line" : "lines"} · {group.customers} {group.customers === 1 ? "customer" : "customers"} ·{" "}
          <b className="font-mono text-sm font-semibold tabular-nums text-[var(--bad)]">QAR {fmt(group.impact)}</b>
        </p>
      </header>
      <ul>{group.rows.map((row) => <PriceRow key={row.issueId} row={row} />)}</ul>
    </section>
  );
}
