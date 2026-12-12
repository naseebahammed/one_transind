"use client";
import { useMemo, useState } from "react";
import { fmt } from "@/lib/format";

export type PayableCreditorRow = {
  accountNo: string;
  name: string;
  b1To30: number;
  b31To60: number;
  b61To90: number;
  b91To120: number;
  b121To180: number;
  b181To360: number;
  overOneYear: number;
  over90: number;
  over180: number;
  total: number;
};

export type PayablesFilter = "all" | "over90" | "over180" | "over1yr";
export type PayablesSort = "total" | "over1yr" | "over90" | "name";

export type PayablesLedgerText = {
  all: string;
  over90: string;
  over180: string;
  over1yr: string;
  searchPlaceholder: string;
  sortLabel: string;
  sortTotal: string;
  sortOver1yr: string;
  sortOver90: string;
  sortName: string;
  supplier: string;
  totalOwed: string;
  risk: string;
  riskCurrent: string;
  riskOver90: string;
  riskOver180: string;
  riskOver1yr: string;
  total: string;
  showAll: string;
  empty: string;
};

export function PayablesLedgerTable({
  rows,
  initialFilter = "all",
  initialSort = "total",
  text,
}: {
  rows: PayableCreditorRow[];
  initialFilter?: PayablesFilter;
  initialSort?: PayablesSort;
  text: PayablesLedgerText;
}) {
  const [filter, setFilter] = useState<PayablesFilter>(initialFilter);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<PayablesSort>(initialSort);
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (filter === "over90" && r.over90 <= 0) return false;
      if (filter === "over180" && r.over180 <= 0) return false;
      if (filter === "over1yr" && r.overOneYear <= 0) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.accountNo.toLowerCase().includes(q);
    });
    return list.sort((a, b) => {
      if (sort === "over1yr") return b.overOneYear - a.overOneYear || b.total - a.total;
      if (sort === "over90") return b.over90 - a.over90 || b.total - a.total;
      if (sort === "name") return a.name.localeCompare(b.name);
      return b.total - a.total;
    });
  }, [rows, filter, search, sort]);

  const visible = showAll ? filtered : filtered.slice(0, 50);

  const totals = useMemo(() => {
    let b1To30 = 0, b31To60 = 0, b61To90 = 0, b91To180 = 0, b181To360 = 0, overOneYear = 0, total = 0;
    for (const r of filtered) {
      b1To30 += r.b1To30;
      b31To60 += r.b31To60;
      b61To90 += r.b61To90;
      b91To180 += r.b91To120 + r.b121To180;
      b181To360 += r.b181To360;
      overOneYear += r.overOneYear;
      total += r.total;
    }
    return { b1To30, b31To60, b61To90, b91To180, b181To360, overOneYear, total };
  }, [filtered]);

  const filters: [PayablesFilter, string][] = [
    ["all", text.all],
    ["over90", text.over90],
    ["over180", text.over180],
    ["over1yr", text.over1yr],
  ];

  const riskChip = (r: PayableCreditorRow) => {
    if (r.overOneYear > 0) return <span className="chip bad plain">{text.riskOver1yr}</span>;
    if (r.over180 > 0) return <span className="chip bad plain">{text.riskOver180}</span>;
    if (r.over90 > 0) return <span className="chip warn plain">{text.riskOver90}</span>;
    return <span className="chip good plain">{text.riskCurrent}</span>;
  };

  const cell = (v: number) => (v === 0 ? "—" : fmt(v));

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="bank-toolbar">
        <div className="tabs" role="group" aria-label={text.risk}>
          {filters.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => {
                setFilter(key);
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
            placeholder={text.searchPlaceholder}
            aria-label={text.searchPlaceholder}
            className="bank-search"
          />
          <label className="ctl">
            {text.sortLabel}
            <select value={sort} onChange={(e) => setSort(e.target.value as PayablesSort)}>
              <option value="total">{text.sortTotal}</option>
              <option value="over1yr">{text.sortOver1yr}</option>
              <option value="over90">{text.sortOver90}</option>
              <option value="name">{text.sortName}</option>
            </select>
          </label>
        </div>
      </div>

      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>{text.supplier}</th>
              <th className="n">1–30d</th>
              <th className="n">31–60d</th>
              <th className="n">61–90d</th>
              <th className="n">91–180d</th>
              <th className="n">181–360d</th>
              <th className="n">&gt; 1 yr</th>
              <th className="n">{text.totalOwed}</th>
              <th className="n">{text.risk}</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={9} className="empty">{text.empty}</td></tr>
            ) : (
              visible.map((r) => {
                const b91To180 = r.b91To120 + r.b121To180;
                return (
                  <tr key={r.accountNo}>
                    <td>
                      <div style={{ fontWeight: 600, color: "var(--ink)" }}>{r.name}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>{r.accountNo}</div>
                    </td>
                    <td className="n num" style={{ color: "var(--muted)" }}>{cell(r.b1To30)}</td>
                    <td className="n num" style={{ color: "var(--muted)" }}>{cell(r.b31To60)}</td>
                    <td className="n num" style={{ color: "var(--muted)" }}>{cell(r.b61To90)}</td>
                    <td className="n num" style={{ color: b91To180 > 0 ? "var(--warn)" : "var(--muted)" }}>
                      {cell(b91To180)}
                    </td>
                    <td className="n num" style={{ color: r.b181To360 > 0 ? "var(--warn)" : "var(--muted)" }}>
                      {cell(r.b181To360)}
                    </td>
                    <td className={`n num${r.overOneYear > 0 ? " down" : ""}`} style={{ fontWeight: r.overOneYear > 0 ? 600 : 400 }}>
                      {cell(r.overOneYear)}
                    </td>
                    <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(r.total)}</td>
                    <td className="n">{riskChip(r)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
          {filtered.length > 0 && (
            <tfoot>
              <tr>
                <td>{text.total} ({filtered.length})</td>
                <td className="n num">{fmt(totals.b1To30)}</td>
                <td className="n num">{fmt(totals.b31To60)}</td>
                <td className="n num">{fmt(totals.b61To90)}</td>
                <td className="n num">{fmt(totals.b91To180)}</td>
                <td className="n num">{fmt(totals.b181To360)}</td>
                <td className={`n num${totals.overOneYear > 0 ? " down" : ""}`}>{fmt(totals.overOneYear)}</td>
                <td className="n num">{fmt(totals.total)}</td>
                <td className="n" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {!showAll && filtered.length > 50 && (
        <div>
          <button type="button" className="btn sm" onClick={() => setShowAll(true)}>
            {text.showAll} ({filtered.length - 50})
          </button>
        </div>
      )}
    </div>
  );
}
