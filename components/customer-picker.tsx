"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { fmt, pct } from "@/lib/format";

export type CustomerPickerRow = {
  id: string;
  name: string;
  category: string;
  mtd: number;
  lastMonth: number;
  href: string;
};

export function CustomerPicker({
  rows,
  selectedId,
  searchPlaceholder,
  showAllLabel,
  showLessLabel,
  emptyLabel,
}: {
  rows: CustomerPickerRow[];
  selectedId: string;
  searchPlaceholder: string;
  showAllLabel: string;
  showLessLabel: string;
  emptyLabel: string;
}) {
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const visible = showAll || search.trim() ? filtered : filtered.slice(0, 12);

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={searchPlaceholder}
        aria-label={searchPlaceholder}
        className="bank-search"
        style={{ width: "100%" }}
      />

      {visible.length === 0 ? (
        <p className="empty">{emptyLabel}</p>
      ) : (
        <div className="cust-list">
          {visible.map((x) => {
            const ch = x.lastMonth > 0 ? pct(x.mtd, x.lastMonth) : null;
            return (
              <Link
                key={x.id}
                className="cust-row"
                href={x.href}
                aria-current={x.id === selectedId ? "true" : undefined}
              >
                <div className="cust-row-main">
                  <div className="cust-row-name" title={x.name}>{x.name}</div>
                  <div className="cust-row-meta mono">
                    {x.id} · {x.category || "—"}
                  </div>
                </div>
                <div className="cust-row-val">
                  <span className="num" style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
                    {fmt(x.mtd)}
                  </span>
                  {ch !== null && (
                    <span className={`num ${ch >= 0 ? "up" : "down"}`} style={{ fontSize: 11 }}>
                      {ch >= 0 ? "▲" : "▼"} {fmt(Math.abs(ch), 0)}%
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {!search.trim() && filtered.length > 12 && (
        <button type="button" className="btn sm" onClick={() => setShowAll((v) => !v)} style={{ justifySelf: "start" }}>
          {showAll ? showLessLabel : `${showAllLabel} (${fmt(filtered.length)})`}
        </button>
      )}
    </div>
  );
}
