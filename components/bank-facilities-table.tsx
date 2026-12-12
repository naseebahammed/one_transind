"use client";
import { useMemo, useState } from "react";
import { fmt, money } from "@/lib/format";
import type { BankPositionKind } from "@/lib/bank-position";

export type FacilityScheduleRow = {
  id: string;
  bank: string;
  account: string;
  facility: string;
  kind: BankPositionKind;
  creditLimit: number | null;
  amount: number;
  available: number | null;
  utilizationPct: number | null;
  rate: number | null;
  annualCost: number | null;
};

export type FacilityScheduleText = {
  all: string;
  borrowing: string;
  cash: string;
  guarantee: string;
  searchPlaceholder: string;
  sortLabel: string;
  sortUtil: string;
  sortAmount: string;
  sortRate: string;
  sortBank: string;
  bankAccount: string;
  facility: string;
  type: string;
  limit: string;
  amount: string;
  available: string;
  utilization: string;
  rate: string;
  annualCost: string;
  total: string;
  empty: string;
};

type CategoryFilter = "all" | BankPositionKind;
type SortKey = "util" | "amount" | "rate" | "bank";

export function BankFacilitiesTable({
  rows,
  initialCategory = "all",
  initialSort = "util",
  text,
}: {
  rows: FacilityScheduleRow[];
  initialCategory?: CategoryFilter;
  initialSort?: SortKey;
  text: FacilityScheduleText;
}) {
  const [category, setCategory] = useState<CategoryFilter>(initialCategory);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>(initialSort);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (category !== "all" && r.kind !== category) return false;
      if (!q) return true;
      return (
        r.bank.toLowerCase().includes(q) ||
        r.account.toLowerCase().includes(q) ||
        r.facility.toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      if (sort === "util") return (b.utilizationPct ?? -1) - (a.utilizationPct ?? -1) || b.amount - a.amount;
      if (sort === "amount") return b.amount - a.amount;
      if (sort === "rate") return (b.rate ?? -1) - (a.rate ?? -1) || b.amount - a.amount;
      return a.bank.localeCompare(b.bank) || a.facility.localeCompare(b.facility);
    });
  }, [rows, category, search, sort]);

  const totals = useMemo(() => {
    let limit = 0, amount = 0, available = 0, annualCost = 0;
    for (const r of filtered) {
      if (r.creditLimit !== null && r.creditLimit > 0) limit += r.creditLimit;
      amount += r.amount;
      if (r.available !== null && r.available > 0) available += r.available;
      if (r.annualCost !== null && r.annualCost > 0) annualCost += r.annualCost;
    }
    return { limit, amount, available, annualCost };
  }, [filtered]);

  const categories: [CategoryFilter, string][] = [
    ["all", text.all],
    ["borrowing", text.borrowing],
    ["cash", text.cash],
    ["guarantee", text.guarantee],
  ];

  const chipForKind = (kind: BankPositionKind) => {
    if (kind === "cash") return <span className="chip good plain">{text.cash}</span>;
    if (kind === "guarantee") return <span className="chip warn plain">{text.guarantee}</span>;
    return <span className="chip plain">{text.borrowing}</span>;
  };

  const utilChip = (pct: number | null) => {
    if (pct === null) return <span style={{ color: "var(--muted)" }}>—</span>;
    const cls = pct >= 90 ? "bad" : pct >= 75 ? "warn" : "good";
    return <span className={`chip ${cls} plain num`}>{fmt(pct, 0)}%</span>;
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="bank-toolbar">
        <div className="tabs" role="group" aria-label={text.type}>
          {categories.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={category === key} onClick={() => setCategory(key)}>
              {label}
            </button>
          ))}
        </div>
        <div className="bank-toolbar-right">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={text.searchPlaceholder}
            aria-label={text.searchPlaceholder}
            className="bank-search"
          />
          <label className="ctl">
            {text.sortLabel}
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="util">{text.sortUtil}</option>
              <option value="amount">{text.sortAmount}</option>
              <option value="rate">{text.sortRate}</option>
              <option value="bank">{text.sortBank}</option>
            </select>
          </label>
        </div>
      </div>

      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>{text.bankAccount}</th>
              <th>{text.facility}</th>
              <th>{text.type}</th>
              <th className="n">{text.limit}</th>
              <th className="n">{text.amount}</th>
              <th className="n">{text.available}</th>
              <th className="n">{text.utilization}</th>
              <th className="n">{text.rate}</th>
              <th className="n">{text.annualCost}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={9} className="empty">{text.empty}</td></tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div style={{ fontWeight: 600, color: "var(--ink)" }}>{r.bank}</div>
                    {r.account !== "—" && (
                      <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{r.account}</div>
                    )}
                  </td>
                  <td style={{ color: "var(--ink)" }}>{r.facility}</td>
                  <td>{chipForKind(r.kind)}</td>
                  <td className="n num" style={{ color: "var(--muted)" }}>
                    {r.creditLimit === null ? "—" : fmt(r.creditLimit)}
                  </td>
                  <td className={`n num${r.kind === "cash" ? " up" : ""}`} style={{ fontWeight: 600 }}>
                    {fmt(r.amount)}
                  </td>
                  <td
                    className={`n num${r.kind === "borrowing" && r.utilizationPct !== null && r.utilizationPct >= 90 ? " down" : ""}`}
                  >
                    {r.available === null ? "—" : fmt(r.available)}
                  </td>
                  <td className="n">{utilChip(r.utilizationPct)}</td>
                  <td className="n num">
                    {r.rate === null ? "—" : `${fmt(r.rate * 100, 2)}%`}
                  </td>
                  <td className="n num" style={{ color: "var(--muted)" }}>
                    {r.annualCost === null ? "—" : `${money(r.annualCost)} QAR`}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {filtered.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={3}>{text.total} ({filtered.length})</td>
                <td className="n num">{totals.limit > 0 ? fmt(totals.limit) : "—"}</td>
                <td className="n num">{fmt(totals.amount)}</td>
                <td className="n num">{totals.available > 0 ? fmt(totals.available) : "—"}</td>
                <td className="n" />
                <td className="n" />
                <td className="n num">{totals.annualCost > 0 ? `${money(totals.annualCost)} QAR` : "—"}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
