"use client";
import { useMemo, useState } from "react";

export type HrStaffRow = {
  id: string;
  name: string;
  company: string;
  department: string;
  designation: string;
  nationality: string;
  joined: string;
  left: string | null;
};

export type HrMovementsText = {
  all: string;
  active: string;
  left: string;
  searchPlaceholder: string;
  employee: string;
  companyDept: string;
  jobTitle: string;
  nationality: string;
  joined: string;
  leftDate: string;
  status: string;
  statusActive: string;
  statusLeft: string;
  showRemaining: string;
  empty: string;
};

type Filter = "all" | "active" | "left";

export function HrMovementsTable({
  rows,
  text,
}: {
  rows: HrStaffRow[];
  text: HrMovementsText;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "active" && r.left) return false;
      if (filter === "left" && !r.left) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.company.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.designation.toLowerCase().includes(q) ||
        r.nationality.toLowerCase().includes(q)
      );
    });
  }, [rows, filter, search]);

  const visible = showAll ? filtered : filtered.slice(0, 50);

  const filters: [Filter, string][] = [
    ["all", text.all],
    ["active", text.active],
    ["left", text.left],
  ];

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="bank-toolbar">
        <div className="tabs" role="group" aria-label={text.status}>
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
        </div>
      </div>

      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>{text.employee}</th>
              <th>{text.companyDept}</th>
              <th>{text.jobTitle}</th>
              <th>{text.nationality}</th>
              <th>{text.joined}</th>
              <th>{text.leftDate}</th>
              <th className="n">{text.status}</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={7} className="empty">{text.empty}</td></tr>
            ) : (
              visible.map((r) => (
                <tr key={`${r.id}-${r.joined}`}>
                  <td>
                    <div style={{ fontWeight: 600, color: "var(--ink)" }}>{r.name}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>{r.id}</div>
                  </td>
                  <td>
                    <div style={{ color: "var(--ink)" }}>{r.company || "—"}</div>
                    {r.department && (
                      <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{r.department}</div>
                    )}
                  </td>
                  <td style={{ color: "var(--muted)" }}>{r.designation || "—"}</td>
                  <td style={{ color: "var(--muted)" }}>{r.nationality || "—"}</td>
                  <td className="mono">{r.joined || "—"}</td>
                  <td className="mono" style={{ color: "var(--muted)" }}>{r.left ?? "—"}</td>
                  <td className="n">
                    {r.left ? (
                      <span className="chip bad plain">{text.statusLeft}</span>
                    ) : (
                      <span className="chip good plain">{text.statusActive}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!showAll && filtered.length > 50 && (
        <div>
          <button type="button" className="btn sm" onClick={() => setShowAll(true)}>
            {text.showRemaining} ({filtered.length - 50})
          </button>
        </div>
      )}
    </div>
  );
}
