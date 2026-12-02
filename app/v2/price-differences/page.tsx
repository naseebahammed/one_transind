import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/guard";
import { fmt } from "@/lib/format";
import { PageSkeleton } from "@/components/PageSkeleton";
import { ProductGroupCard } from "./_components/ProductGroupCard";
import { loadPriceDifferenceLines, SINCE_DAYS } from "./_lib/po-database";
import { groupByProduct, totals } from "./_lib/price-differences";

export const metadata = { title: "Price differences · One Transind" };

const STATUSES = [["open", "Open"], ["resolved", "Resolved"], ["all", "All"]] as const;
type Params = Promise<{ q?: string; status?: string }>;

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<PageSkeleton kpis={4} hasFilters panels={2} />}><Content searchParams={searchParams} /></Suspense>;
}

const href = (q: string, status: string) => `/v2/price-differences?${new URLSearchParams({ ...(q ? { q } : {}), status })}`;

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[var(--r)] border border-[var(--line)] bg-[var(--panel)] p-5 text-sm text-[var(--text)]">
      <h3 className="mb-1 font-semibold text-[var(--ink)]">{title}</h3>
      {children}
    </div>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireUser("trading");
  const { q = "", status: rawStatus } = await searchParams;
  const status = STATUSES.some(([key]) => key === rawStatus) ? rawStatus! : "open";

  let lines;
  try {
    lines = await loadPriceDifferenceLines();
  } catch (error) {
    return <Notice title="Could not read the PO database">{error instanceof Error ? error.message : "Unknown error"}. Check the PO_DB_* settings and that the server can reach that database.</Notice>;
  }
  if (!lines) {
    return (
      <Notice title="PO database is not connected">
        Add <code className="font-mono">PO_DB_HOST</code>, <code className="font-mono">PO_DB_NAME</code>, <code className="font-mono">PO_DB_USER</code>, <code className="font-mono">PO_DB_PASSWORD</code> (and optionally <code className="font-mono">PO_DB_PORT</code>, <code className="font-mono">PO_DB_SSL</code>) to <code className="font-mono">.env.local</code>, using a read-only user, then restart the app.
      </Notice>
    );
  }

  const groups = groupByProduct(status === "all" ? lines : lines.filter((line) => line.status === status), q);
  const sum = totals(groups);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-lg font-semibold text-[var(--ink)]">Price differences by product</h2>
          <p className="text-xs text-[var(--muted)]">Customer LPO price against our price, last {SINCE_DAYS} days</p>
        </div>
        <nav className="flex rounded-lg border border-[var(--line)] bg-[var(--panel)] p-0.5 text-xs" aria-label="Status">
          {STATUSES.map(([key, label]) => (
            <Link key={key} href={href(q, key)} aria-current={status === key ? "page" : undefined} className={`rounded-md px-3 py-1.5 font-medium ${status === key ? "bg-[var(--brand-soft)] text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]"}`}>{label}</Link>
          ))}
        </nav>
        <form action="/v2/price-differences" className="flex">
          <input type="hidden" name="status" value={status} />
          <input name="q" type="search" defaultValue={q} placeholder="Search product, customer, LPO" aria-label="Search" className="w-64 max-w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--brand)] focus:outline-none" />
        </form>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["Products", fmt(sum.products)], ["Lines", fmt(sum.lines)], ["Customers", fmt(sum.customers)], ["Impact", `QAR ${fmt(sum.impact)}`]] as const).map(([label, value]) => (
          <div key={label} className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3.5 py-2">
            <dt className="text-xs text-[var(--muted)]">{label}</dt>
            <dd className={`font-mono text-lg font-semibold tabular-nums ${label === "Impact" ? "text-[var(--bad)]" : "text-[var(--ink)]"}`}>{value}</dd>
          </div>
        ))}
      </dl>

      {groups.length ? (
        <div className="grid gap-3">{groups.map((group) => <ProductGroupCard key={group.productCode || group.productName} group={group} />)}</div>
      ) : (
        <Notice title="Nothing to show">No price differences match this filter.</Notice>
      )}
    </div>
  );
}
