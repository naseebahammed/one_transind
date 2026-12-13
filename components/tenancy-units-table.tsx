"use client";
import { useMemo, useState } from "react";
import { fmt } from "@/lib/format";

export type TenancyUnitRow = {
  key: string;
  building: string;
  unit: string;
  kind: "empty" | "ended" | "ending";
  status: string;
  tenant: string;
  end: string;
  rent: number | null;
};

export type TenancyUnitsText = {
  all: string;
  emptyNow: string;
  ended: string;
  endingSoon: string;
  searchPlaceholder: string;
  buildingUnit: string;
  status: string;
  tenant: string;
  contractEnd: string;
  rentMonth: string;
  totalRisk: string;
  showRemaining: string;
  noMatches: string;
};

type Filter = "all" | "empty" | "ended" | "ending";

export function TenancyUnitsTable({
  rows,
  text,
}: {
  rows: TenancyUnitRow[];
  text: TenancyUnitsText;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "all" && r.kind !== filter) return false;
      if (!q) return true;
      return (
        r.building.toLowerCase().includes(q) ||
        r.unit.toLowerCase().includes(q) ||
        r.tenant.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [rows, filter, search]);

  const visible = showAll ? filtered : filtered.slice(0, 25);
  const totalRent = filtered.reduce((s, r) => s + (r.rent ?? 0), 0);

  const filters: [Filter, string][] = [
    ["all", text.all],
    ["empty", text.emptyNow],
    ["ended", text.ended],
    ["ending", text.endingSoon],
  ];

  const statusChip = (r: TenancyUnitRow) => {
    const cls = r.kind === "ending" ? "warn" : "bad";
    return <span className={`chip ${cls} plain`}>{r.status}</span>;
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="bank-toolbar">
        <div className="tabs" role="group" aria-label={text.status}>
          {filters.map(([k, label]) => (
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
            placeholder={text.searchPlaceholder}
            aria-label={text.searchPlaceholder}
            className="bank-search"
          />
        </div>
      </div>

      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>{text.buildingUnit}</th>
              <th>{text.status}</th>
              <th>{text.tenant}</th>
              <th>{text.contractEnd}</th>
              <th className="n">{text.rentMonth}</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={5} className="empty">{text.noMatches}</td></tr>
            ) : (
              visible.map((r) => (
                <tr key={r.key}>
                  <td>
                    <div style={{ fontWeight: 600, color: "var(--ink)" }}>{r.building}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>{r.unit}</div>
                  </td>
                  <td>{statusChip(r)}</td>
                  <td style={{ color: "var(--muted)" }}>{r.tenant || "—"}</td>
                  <td className="mono" style={{ color: "var(--muted)" }}>{r.end || "—"}</td>
                  <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>
                    {r.rent ? fmt(r.rent) : "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {filtered.length > 0 && totalRent > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4}>{text.totalRisk} ({filtered.length})</td>
                <td className="n num" style={{ color: "var(--warn)" }}>{fmt(totalRent)} QAR</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {!showAll && filtered.length > 25 && (
        <div>
          <button type="button" className="btn sm" onClick={() => setShowAll(true)}>
            {text.showRemaining} ({filtered.length - 25})
          </button>
        </div>
      )}
    </div>
  );
}
