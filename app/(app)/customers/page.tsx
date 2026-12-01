import { requireUser } from "@/lib/guard";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getCustomers } from "@/lib/data";
import { link } from "@/lib/url";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { translator, type Language } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import { getOutstandingByCustomer, getReceivables } from "@/lib/receivables";
import { fmt, MONTHS, MONTH_NAMES, pct } from "@/lib/format";
import { OutstandingTable } from "@/components/OutstandingTable";
import { MonthSelect } from "@/components/MonthSelect";
import { CompanySelect } from "@/components/CompanySelect";
import { YearSelect } from "@/components/YearSelect";
import { BrandList, Kpi, MonthBars, Panel } from "@/components/ui";
import { PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Customers · One Transind" };

export default function Page({ searchParams }: { searchParams: Promise<{ c?: string; all?: string; pending?: string; m?: string; year?: string; g?: string }> }) {
  return <Suspense fallback={<PageSkeleton kpis={0} hasFilters panels={2} />}><Content searchParams={searchParams} /></Suspense>;
}

async function OutstandingPanel({
  owingPromise,
  group,
  language,
}: {
  owingPromise: ReturnType<typeof getOutstandingByCustomer>;
  group?: string;
  language: Language;
}) {
  const owing = await owingPromise;
  const translate = translator(language);
  return (
    <Panel title={translate("Outstanding by customer")} src={`${translate("QAR, top 50 by overdue amount")}${group ? ` · ${group}` : ""}`}>
      <OutstandingTable rows={owing} />
    </Panel>
  );
}

async function PendingOrdersPanel({
  arPromise,
  customerId,
  customerName,
  pending,
  all,
  m,
  rawYear,
  g,
  language,
}: {
  arPromise: ReturnType<typeof getReceivables>;
  customerId: string;
  customerName: string;
  pending?: string;
  all?: string;
  m?: string;
  rawYear?: string;
  g?: string;
  language: Language;
}) {
  const ar = await arPromise;
  const translate = translator(language);
  return (
    <Panel title={translate("Ordered, not yet delivered")} src={`${customerName} · ${translate("QAR, reservations without a delivery order")}`}>
      {ar.pending.length ? <div className="tw"><table>
        <thead><tr><th>{translate("Invoice")}</th><th>{translate("Date")}</th><th>{translate("Salesman")}</th><th className="n">{translate("Amount")}</th></tr></thead>
        <tbody>{(pending ? ar.pending : ar.pending.slice(0, 10)).map((p) => <tr key={p.invoice}><td className="mono">{p.invoice}</td><td>{p.date}</td><td>{p.salesman ?? "—"}</td><td className="n num">{fmt(p.amount)}</td></tr>)}</tbody>
      </table></div> : <p className="empty">{translate("None pending")}.</p>}
      {!pending && ar.pending.length > 10 && <Link className="btn sm" href={link("/customers", { m, year: rawYear, g, c: customerId, all, pending: "1" })} style={{ marginTop: 10, display: "inline-block" }}>{translate("Show all")} ({fmt(ar.pending.length)})</Link>}
    </Panel>
  );
}

async function ArAgingPanel({ arPromise, language }: { arPromise: ReturnType<typeof getReceivables>; language: Language }) {
  const ar = await arPromise;
  const translate = translator(language);
  return (
    <Panel title={translate("AR aging")} src={translate("QAR, days past due date")}>
      <div className="tw"><table>
        <thead><tr>{ar.aging.map((a) => <th key={a.bucket} className="n">{a.bucket}</th>)}<th className="n">{translate("Total")}</th></tr></thead>
        <tbody><tr>{ar.aging.map((a) => <td key={a.bucket} className="n num">{fmt(a.value)}</td>)}<td className="n num"><b>{fmt(ar.aging.reduce((t, a) => t + a.value, 0))}</b></td></tr></tbody>
      </table></div>
    </Panel>
  );
}

async function Content({ searchParams }: { searchParams: Promise<{ c?: string; all?: string; pending?: string; m?: string; year?: string; g?: string }> }) {
  await connection();
  const [, language, { c: id, all, pending, m, year: rawYear, g }] = await Promise.all([
    requireUser("customers"),
    getLanguage(),
    searchParams,
  ]);
  const translate = translator(language);
  const now = currentCalendarPeriod();
  const pickMonth = Number(m), pickYear = Number(rawYear);
  const targetYear = Number.isInteger(pickYear) && pickYear > 0 ? pickYear : now.year;
  const targetMonth = Number.isInteger(pickMonth) && pickMonth >= 1 && pickMonth <= 12 ? pickMonth - 1 : now.month;
  const d = await getCustomers(targetYear, targetMonth);
  // Keep the chosen month and year in every link on this page.
  const href = (params: Record<string, string | undefined>) => link("/customers", { m, year: rawYear, g, ...params });
  const topYear = Math.max(now.year, d.latest.year);
  const years = [topYear - 2, topYear - 1, topYear];
  // Groups come from the customers loaded here (top 60 by YTD sales).
  const groups = [...new Set(d.customers.map((x) => x.group).filter(Boolean))].sort();
  const group = groups.includes(g ?? "") ? g : undefined;
  const list = group ? d.customers.filter((x) => x.group === group) : d.customers;
  const c = list.find((x) => x.id === id) ?? list[0];
  const filters = (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <MonthSelect value={d.month} max={d.year === now.year ? now.month : 11} names={MONTH_NAMES} partial={d.year === now.year ? now.month : undefined} year={d.year} base={link("/customers", { year: String(d.year), c: id, all, g: group })} />
      <YearSelect years={years} value={d.year} base={link("/customers", { m: String(d.month + 1), c: id, all, g: group })} />
      <CompanySelect label={translate("Customer group")} param="g" companies={groups.map((x) => ({ id: x, name: x }))} value={group ?? "all"} allLabel={translate("All groups")} base={link("/customers", { m: String(d.month + 1), year: String(d.year) })} />
    </div>
  );
  if (!c) return <div style={{ display: "grid", gap: 16 }}>{filters}<p className="empty">No customers.</p></div>;
  // Kick off live ERP receivables queries in parallel and stream their panels independently.
  const arPromise = getReceivables(c.id);
  const owingPromise = getOutstandingByCustomer(50, group);
  const label = `${MONTHS[d.month]} ${d.year}`, ch = pct(c.mtd, c.lastMonth);
  const series = [Array.from({ length: 12 }, (_, i) => (i <= d.month ? c.months[i] ?? 0 : null))];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {filters}
      <div className="split" style={{ alignItems: "start" }}>
        <div style={{ display: "grid", gap: 16, alignContent: "start", minWidth: 0 }}>
          <Panel title={translate("Customers")} src={`${translate("Top")} ${list.length} / ${fmt(d.customerCount)} ${translate("by YTD sales")}`}>
            <div className="list">
              {(all ? list : list.slice(0, 10)).map((x) => (
                <Link key={x.id} className="row" href={href({ c: x.id, all })} aria-current={x.id === c.id}>
                  <span><b style={{ color: "var(--ink)" }}>{x.name}</b><br /><span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>{x.id} · {x.category}</span></span>
                  <span className="num">{fmt(x.mtd)}</span>
                </Link>
              ))}
            </div>
            {!all && list.length > 10 && <Link className="btn sm" href={href({ c: c.id, all: "1" })} style={{ marginTop: 10, display: "inline-block" }}>{translate("Show all")} ({fmt(list.length)})</Link>}
          </Panel>
          <Suspense fallback={<PanelSkeleton span={12} height={220} />}>
            <OutstandingPanel owingPromise={owingPromise} group={group} language={language} />
          </Suspense>
          <Suspense fallback={<PanelSkeleton span={12} height={160} />}>
            <PendingOrdersPanel arPromise={arPromise} customerId={c.id} customerName={c.name} pending={pending} all={all} m={m} rawYear={rawYear} g={g} language={language} />
          </Suspense>
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start", minWidth: 0 }}>
          <Panel title={c.name} src={<span className="chip plain"><span className="mono">{c.id}</span></span>}>
            <div className="kpis">
              <Kpi label={`${translate("Sales")} ${label}`} value={fmt(c.mtd)} delta={`${ch >= 0 ? "▲" : "▼"} ${fmt(Math.abs(ch), 1)}% ${translate("vs previous month")}`} up={ch >= 0} />
              <Kpi label={translate("Year to date")} value={fmt(c.ytd)} />
              <Kpi label={translate("Channel")} value={c.category || "—"} delta={c.group || undefined} up />
            </div>
          </Panel>
          <Panel title={`${translate("Brand sales")} · ${label}`}><BrandList brands={c.brands} /></Panel>
          <Panel title={`${translate("Monthly sales")} ${d.year}`} src="QAR"><MonthBars series={series} /></Panel>
          <Suspense fallback={<PanelSkeleton span={12} height={120} />}>
            <ArAgingPanel arPromise={arPromise} language={language} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
