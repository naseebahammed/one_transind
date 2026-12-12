"use client";
import { useMemo, useState } from "react";
import { fmt, MONTHS, sum } from "@/lib/format";

type Row = { sub: string; m: number[] };
type Group = { main: string; kind: "revenue" | "cost"; rows: Row[] };
const SECTIONS = [
  ["revenue", "Revenue", "Total revenue"],
  ["cost", "Costs", "Total costs"],
] as const;

type DisplayMode = "qar" | "pct";

/** The "By account" grid of the monthly P&L: searchable, expandable main->sub groups, plus a QAR / % of Revenue common-size toggle. */
export function PnlAccountTable({
  groups,
  monthlyRevenue,
}: {
  groups: Group[];
  monthlyRevenue?: number[];
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<DisplayMode>("qar");

  const revByMonth = useMemo(() => {
    if (monthlyRevenue && monthlyRevenue.length === 12) return monthlyRevenue;
    const revGroups = groups.filter((g) => g.kind === "revenue");
    return Array.from({ length: 12 }, (_, i) => sum(revGroups.flatMap((g) => g.rows.map((r) => r.m[i]))));
  }, [groups, monthlyRevenue]);

  const totalRev = useMemo(() => sum(revByMonth), [revByMonth]);

  const allOpen = open.size === groups.length && groups.length > 0;
  const toggle = (main: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(main)) next.add(main);
      return next;
    });

  const q = search.trim().toLowerCase();

  const renderVal = (v: number, monthIdx: number | null) => {
    if (mode === "pct") {
      const denom = monthIdx !== null ? revByMonth[monthIdx] : totalRev;
      if (!denom) return "–";
      return `${fmt((v / denom) * 100, 1)}%`;
    }
    return v ? fmt(v) : "–";
  };

  const cell = (v: number, monthIdx: number | null, key?: number) => (
    <td key={key} className={`n num${v < 0 ? " down" : ""}`}>
      {renderVal(v, monthIdx)}
    </td>
  );

  const pctRevCell = (tot: number) => (
    <td className="n num" style={{ color: "var(--muted)" }}>
      {totalRev > 0 ? `${fmt((Math.abs(tot) / totalRev) * 100, 1)}%` : "–"}
    </td>
  );

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="bank-toolbar">
        <div className="bank-toolbar-left">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search main or sub account..."
            aria-label="Search main or sub account"
            className="bank-search"
          />
          <div className="tabs" role="group" aria-label="Display mode">
            <button type="button" aria-pressed={mode === "qar"} onClick={() => setMode("qar")}>
              QAR
            </button>
            <button type="button" aria-pressed={mode === "pct"} onClick={() => setMode("pct")}>
              % of revenue
            </button>
          </div>
        </div>
        <div className="bank-toolbar-right">
          <button
            type="button"
            className="btn sm"
            onClick={() => setOpen(allOpen ? new Set() : new Set(groups.map((g) => g.main)))}
          >
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        </div>
      </div>

      <div className="tw">
        <table className="pl">
          <thead>
            <tr>
              <th>Account</th>
              {MONTHS.map((m) => (
                <th key={m} className="n">{m}</th>
              ))}
              <th className="n">Total</th>
              <th className="n">% Rev</th>
            </tr>
          </thead>
          {SECTIONS.map(([kind, title, totalLabel]) => {
            const list = groups.filter((g) => g.kind === kind);
            if (!list.length) return null;

            const filteredList = list
              .map((g) => {
                if (!q) return g;
                const mainHit = g.main.toLowerCase().includes(q);
                const rows = mainHit ? g.rows : g.rows.filter((r) => r.sub.toLowerCase().includes(q));
                return { ...g, rows };
              })
              .filter((g) => g.rows.length > 0);

            if (!filteredList.length) return null;

            const monthly = Array.from({ length: 12 }, (_, i) =>
              sum(filteredList.flatMap((g) => g.rows.map((r) => r.m[i]))),
            );
            const secTotal = sum(monthly);

            return [
              <tbody key={`${kind}-title`}>
                <tr className="sec"><td colSpan={15}>{title}</td></tr>
              </tbody>,
              ...filteredList.map(({ main, rows }) => {
                const months = Array.from({ length: 12 }, (_, i) => sum(rows.map((r) => r.m[i])));
                const grpTotal = sum(months);
                const isOpen = open.has(main) || Boolean(q);
                return (
                  <tbody key={main}>
                    <tr className="grp">
                      <td>
                        <button type="button" className="pl-toggle" aria-expanded={isOpen} onClick={() => toggle(main)}>
                          <span aria-hidden="true">{isOpen ? "▾" : "▸"}</span> {main} <small>({rows.length})</small>
                        </button>
                      </td>
                      {months.map((v, i) => cell(v, i, i))}
                      {cell(grpTotal, null)}
                      {pctRevCell(grpTotal)}
                    </tr>
                    {isOpen &&
                      rows.map((r) => {
                        const rowTotal = sum(r.m);
                        return (
                          <tr key={r.sub}>
                            <td style={{ paddingInlineStart: 30 }}>{r.sub}</td>
                            {r.m.map((v, i) => cell(v, i, i))}
                            {cell(rowTotal, null)}
                            {pctRevCell(rowTotal)}
                          </tr>
                        );
                      })}
                  </tbody>
                );
              }),
              <tbody key={`${kind}-total`}>
                <tr className="tot">
                  <td>{totalLabel}</td>
                  {monthly.map((v, i) => cell(v, i, i))}
                  {cell(secTotal, null)}
                  {pctRevCell(secTotal)}
                </tr>
              </tbody>,
            ];
          })}
        </table>
      </div>
    </div>
  );
}
