"use client";
import { useMemo, useState } from "react";
import { fmt } from "@/lib/format";
import type { CustomerOutstanding } from "@/lib/receivables";

const COLUMNS = [
  ["name", "Customer"],
  ["overdue", "Overdue (QAR)"],
  ["oldestOverdueDays", "Oldest overdue"],
  ["balance", "Total outstanding"],
] as const;
type Key = (typeof COLUMNS)[number][0];
type Filter = "all" | "overdue" | "over90";

/** Sortable, searchable, filterable table of top customer receivables balances. */
export function OutstandingTable({ rows }: { rows: CustomerOutstanding[] }) {
  const [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: "overdue", down: true });
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (filter === "overdue" && r.overdue <= 0) return false;
        if (filter === "over90" && r.oldestOverdueDays < 90) return false;
        if (!q) return true;
        return r.name.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const x = a[sort.key];
        const y = b[sort.key];
        return (typeof x === "string" ? x.localeCompare(y as string) : x - (y as number)) * (sort.down ? -1 : 1);
      });
  }, [rows, filter, search, sort]);

  const visible = showAll ? filtered : filtered.slice(0, 20);
  const totalOverdue = filtered.reduce((s, r) => s + r.overdue, 0);
  const totalBalance = filtered.reduce((s, r) => s + r.balance, 0);

  const ageChip = (days: number) => {
    if (!days) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = days >= 90 ? "bad" : days >= 30 ? "warn" : "good";
    return <span className={`chip ${cls} plain num`}>{fmt(days)}d</span>;
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="bank-toolbar">
        <div className="tabs" role="group" aria-label="Filter overdue customers">
          {(
            [
              ["all", "All"],
              ["overdue", "Overdue"],
              ["over90", "Over 90 days"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={filter === k}
              onClick={() => {
                setFilter(k);
                setShowAll(false);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="bank-toolbar-right">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setShowAll(false);
            }}
            placeholder="Search customer..."
            aria-label="Search customer"
            className="bank-search"
          />
        </div>
      </div>

      <div className="tw">
        <table className="sticky-col">
          <thead>
            <tr>
              {COLUMNS.map(([key, label]) => (
                <th
                  key={key}
                  className={key === "name" ? undefined : "n"}
                  aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : "none"}
                >
                  <button
                    type="button"
                    onClick={() => setSort({ key, down: sort.key === key ? !sort.down : key !== "name" })}
                    style={{ all: "inherit", cursor: "pointer" }}
                  >
                    {label}
                    {sort.key === key ? (sort.down ? " ▼" : " ▲") : ""}
                  </button>
                </th>
              ))}
              <th className="n">Overdue %</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={5} className="empty">No customers match this filter.</td></tr>
            ) : (
              visible.map((o) => {
                const overduePct = o.balance > 0 ? (o.overdue / o.balance) * 100 : 0;
                return (
                  <tr key={o.name}>
                    <td style={{ fontWeight: 600, color: "var(--ink)" }}>{o.name}</td>
                    <td className={`n num${o.overdue > 0 ? " down" : ""}`} style={{ fontWeight: o.overdue > 0 ? 600 : 400 }}>
                      {fmt(o.overdue)}
                    </td>
                    <td className="n">{ageChip(o.oldestOverdueDays)}</td>
                    <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(o.balance)}</td>
                    <td className="n num" style={{ color: overduePct >= 50 ? "var(--warn)" : "var(--muted)" }}>
                      {o.balance > 0 ? `${fmt(overduePct, 0)}%` : "—"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {filtered.length > 0 && (
            <tfoot>
              <tr>
                <td>Total ({fmt(filtered.length)})</td>
                <td className="n num down">{fmt(totalOverdue)}</td>
                <td className="n" />
                <td className="n num">{fmt(totalBalance)}</td>
                <td className="n num">{totalBalance > 0 ? `${fmt((totalOverdue / totalBalance) * 100, 0)}%` : "—"}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {filtered.length > 20 && (
        <div>
          <button type="button" className="btn sm" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Show less" : `Show all (${fmt(filtered.length)})`}
          </button>
        </div>
      )}
    </div>
  );
}
