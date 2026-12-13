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
import { fmt, MONTHS, MONTH_NAMES, money, pct, sum } from "@/lib/format";
import { OutstandingTable } from "@/components/OutstandingTable";
import { CustomerPicker } from "@/components/customer-picker";
import { MonthSelect } from "@/components/MonthSelect";
import { CompanySelect } from "@/components/CompanySelect";
import { YearSelect } from "@/components/YearSelect";
import { BrandList, HBars, Kpi, MonthBars, Panel } from "@/components/ui";
import { KpiSkeleton, PageSkeleton, PanelSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Customers · One Transind" };

type Params = Promise<{ c?: string; pending?: string; m?: string; year?: string; g?: string; tab?: string }>;
const TABS = [
  ["profile", "Account profile"],
  ["credit", "Overdue & credit"],
] as const;

export default function Page({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<PageSkeleton kpis={4} hasFilters panels={2} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function CustomerArKpi({
  arPromise,
  language,
}: {
  arPromise: ReturnType<typeof getReceivables>;
  language: Language;
}) {
  const ar = await arPromise;
  const translate = translator(language);
  const totalAr = sum(ar.aging.map((a) => a.value));
  const pendingVal = sum(ar.pending.map((p) => p.amount));
  const overdueVal = sum(
    ar.aging.filter((a) => !/not due|current|0/i.test(a.bucket)).map((a) => a.value),
  );
  return (
    <Kpi
      label={translate("AR balance")}
      value={money(totalAr)}
      unit="QAR"
      delta={
        ar.pending.length > 0
          ? `${fmt(ar.pending.length)} ${translate("pending orders")} (${money(pendingVal)})`
          : overdueVal > 0
            ? `${money(overdueVal)} ${translate("past due")}`
            : translate("Current")
      }
      up={overdueVal <= 0}
    />
  );
}

async function CreditKpis({
  owingPromise,
  customerCount,
  language,
}: {
  owingPromise: ReturnType<typeof getOutstandingByCustomer>;
  customerCount: number;
  language: Language;
}) {
  const owing = await owingPromise;
  const translate = translator(language);
  const totalOverdue = sum(owing.map((r) => r.overdue));
  const totalBalance = sum(owing.map((r) => r.balance));
  const over90Count = owing.filter((r) => r.oldestOverdueDays >= 90).length;
  const overduePct = totalBalance > 0 ? (totalOverdue / totalBalance) * 100 : 0;

  return (
    <div className="kpis">
      <Kpi
        label={translate("Top-50 overdue")}
        value={money(totalOverdue)}
        unit="QAR"
        delta={`${fmt(overduePct, 1)}% ${translate("of top-50 balance")}`}
        up={overduePct < 30}
      />
      <Kpi
        label={translate("Top-50 outstanding")}
        value={money(totalBalance)}
        unit="QAR"
        delta={`${fmt(owing.length)} ${translate("debtor accounts")}`}
      />
      <Kpi
        label={translate("Accounts > 90 days")}
        value={fmt(over90Count)}
        delta={translate("oldest overdue ≥ 90d")}
        up={over90Count === 0}
      />
      <Kpi
        label={translate("Active customers")}
        value={fmt(customerCount)}
        delta={translate("with YTD sales")}
      />
    </div>
  );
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
    <Panel
      title={translate("Outstanding by customer")}
      src={`${translate("QAR, top 50 by overdue amount")}${group ? ` · ${group}` : ""}`}
    >
      <OutstandingTable rows={owing} />
    </Panel>
  );
}

async function PendingOrdersPanel({
  arPromise,
  customerId,
  customerName,
  pending,
  m,
  rawYear,
  g,
  language,
}: {
  arPromise: ReturnType<typeof getReceivables>;
  customerId: string;
  customerName: string;
  pending?: string;
  m?: string;
  rawYear?: string;
  g?: string;
  language: Language;
}) {
  const ar = await arPromise;
  const translate = translator(language);
  const totalPending = sum(ar.pending.map((p) => p.amount));
  return (
    <Panel
      title={translate("Ordered, not yet delivered")}
      src={`${customerName} · ${fmt(ar.pending.length)} ${translate("orders")}`}
    >
      {ar.pending.length ? (
        <div className="tw compact">
          <table>
            <thead>
              <tr>
                <th>{translate("Invoice")}</th>
                <th>{translate("Date")}</th>
                <th>{translate("Salesman")}</th>
                <th className="n">{translate("Amount (QAR)")}</th>
              </tr>
            </thead>
            <tbody>
              {(pending ? ar.pending : ar.pending.slice(0, 10)).map((p) => (
                <tr key={p.invoice}>
                  <td className="mono">{p.invoice}</td>
                  <td className="mono" style={{ color: "var(--muted)" }}>{p.date}</td>
                  <td style={{ color: "var(--muted)" }}>{p.salesman ?? "—"}</td>
                  <td className="n num" style={{ fontWeight: 600, color: "var(--ink)" }}>{fmt(p.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>{translate("Total")} ({fmt(ar.pending.length)})</td>
                <td className="n num">{fmt(totalPending)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="empty">{translate("None pending")}.</p>
      )}
      {!pending && ar.pending.length > 10 && (
        <Link
          className="btn sm"
          href={link("/customers", { m, year: rawYear, g, c: customerId, tab: "profile", pending: "1" })}
          style={{ marginTop: 10, display: "inline-block" }}
        >
          {translate("Show all")} ({fmt(ar.pending.length)})
        </Link>
      )}
    </Panel>
  );
}

async function ArAgingPanel({
  arPromise,
  language,
}: {
  arPromise: ReturnType<typeof getReceivables>;
  language: Language;
}) {
  const ar = await arPromise;
  const translate = translator(language);
  const total = sum(ar.aging.map((a) => a.value));
  const bucketCls = (bucket: string) => {
    if (/90|120|180|over|360|\+/i.test(bucket)) return "bad";
    if (/31|60|61/i.test(bucket)) return "warn";
    return undefined;
  };
  return (
    <Panel title={translate("AR aging")} src={`${translate("Total")}: ${money(total)} QAR`}>
      {ar.aging.length && total > 0 ? (
        <HBars
          rows={ar.aging.map((a) => ({
            l: a.bucket,
            v: a.value,
            cls: bucketCls(a.bucket),
            after: total > 0 ? `${fmt((a.value / total) * 100, 1)}%` : undefined,
          }))}
          unit=" QAR"
        />
      ) : (
        <p className="empty">{translate("No outstanding balance")}</p>
      )}
    </Panel>
  );
}

async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  const [, language, { c: id, pending, m, year: rawYear, g, tab: rawTab }] = await Promise.all([
    requireUser("customers"),
    getLanguage(),
    searchParams,
  ]);
  const translate = translator(language);
  const now = currentCalendarPeriod();
  const pickMonth = Number(m);
  const pickYear = Number(rawYear);
  const targetYear = Number.isInteger(pickYear) && pickYear > 0 ? pickYear : now.year;
  const targetMonth = Number.isInteger(pickMonth) && pickMonth >= 1 && pickMonth <= 12 ? pickMonth - 1 : now.month;

  const d = await getCustomers(targetYear, targetMonth);
  const tab = TABS.find(([k]) => k === rawTab)?.[0] ?? "profile";
  const topYear = Math.max(now.year, d.latest.year);
  const years = [topYear - 2, topYear - 1, topYear];
  const groups = [...new Set(d.customers.map((x) => x.group).filter(Boolean))].sort();
  const group = groups.includes(g ?? "") ? g : undefined;
  const list = group ? d.customers.filter((x) => x.group === group) : d.customers;
  const c = list.find((x) => x.id === id) ?? list[0];

  const href = (params: Record<string, string | undefined>) =>
    link("/customers", { m, year: rawYear, g: group, tab, ...params });

  const toolbar = (
    <div className="bank-toolbar">
      <div className="bank-toolbar-left">
        <nav className="tabs" aria-label={translate("Customer views")}>
          {TABS.map(([k, label]) => (
            <Link
              key={k}
              href={link("/customers", { m, year: rawYear, g: group, c: id, tab: k })}
              aria-pressed={tab === k}
              style={{ textDecoration: "none" }}
            >
              {translate(label)}
            </Link>
          ))}
        </nav>
      </div>

      <div className="bank-toolbar-right">
        <CompanySelect
          label={translate("Group")}
          param="g"
          companies={groups.map((x) => ({ id: x, name: x }))}
          value={group ?? "all"}
          allLabel={translate("All groups")}
          base={link("/customers", { m: String(d.month + 1), year: String(d.year), tab })}
        />
        <YearSelect
          years={years}
          value={d.year}
          base={link("/customers", { m: String(d.month + 1), c: id, g: group, tab })}
        />
        <MonthSelect
          value={d.month}
          max={d.year === now.year ? now.month : 11}
          names={MONTH_NAMES}
          partial={d.year === now.year ? now.month : undefined}
          year={d.year}
          base={link("/customers", { year: String(d.year), c: id, g: group, tab })}
        />
      </div>
    </div>
  );

  if (!c) {
    return (
      <>
        {toolbar}
        <p className="empty">{translate("No customers.")}</p>
      </>
    );
  }

  const arPromise = tab === "profile" ? getReceivables(c.id) : null;
  const owingPromise = tab === "credit" ? getOutstandingByCustomer(50, group) : null;

  const label = `${MONTHS[d.month]} ${d.year}`;
  const ch = c.lastMonth > 0 ? pct(c.mtd, c.lastMonth) : null;
  const listYtdTotal = sum(list.map((x) => x.ytd));
  const ytdShare = listYtdTotal > 0 ? (c.ytd / listYtdTotal) * 100 : null;
  const series = [Array.from({ length: 12 }, (_, i) => (i <= d.month ? c.months[i] ?? 0 : null))];

  return (
    <>
      {toolbar}

      {/* TAB 1: ACCOUNT PROFILE */}
      {tab === "profile" && (
        <>
          <div className="kpis">
            <Kpi
              label={`${translate("Sales")} · ${label}`}
              value={money(c.mtd)}
              unit="QAR"
              delta={
                ch !== null
                  ? `${ch >= 0 ? "▲" : "▼"} ${fmt(Math.abs(ch), 1)}% ${translate("vs previous month")}`
                  : c.name
              }
              up={ch !== null ? ch >= 0 : undefined}
            />
            <Kpi
              label={translate("Year to date")}
              value={money(c.ytd)}
              unit="QAR"
              delta={ytdShare !== null ? `${fmt(ytdShare, 1)}% ${translate("of top")} ${list.length}` : undefined}
            />
            <Suspense fallback={<KpiSkeleton />}>
              <CustomerArKpi arPromise={arPromise!} language={language} />
            </Suspense>
            <Kpi
              label={translate("Channel")}
              value={c.category || "—"}
              delta={c.group || c.id}
            />
          </div>

          <div className="split" style={{ alignItems: "start" }}>
            {/* Left: Searchable Customer Directory */}
            <Panel
              title={translate("Customers")}
              src={`${translate("Top")} ${list.length} / ${fmt(d.customerCount)}`}
            >
              <CustomerPicker
                rows={list.map((x) => ({
                  id: x.id,
                  name: x.name,
                  category: x.category,
                  mtd: x.mtd,
                  lastMonth: x.lastMonth,
                  href: href({ c: x.id, tab: "profile" }),
                }))}
                selectedId={c.id}
                searchPlaceholder={translate("Search customer, ID, channel...")}
                showAllLabel={translate("Show all")}
                showLessLabel={translate("Show less")}
                emptyLabel={translate("No customers match your search.")}
              />
            </Panel>

            {/* Right: Selected Customer 360° Workspace */}
            <div style={{ display: "grid", gap: 16, alignContent: "start", minWidth: 0 }}>
              <Panel
                title={`${c.name} · ${translate("Monthly sales")} ${d.year}`}
                src={<span className="chip plain mono">{c.id}</span>}
              >
                <MonthBars series={series} />
              </Panel>

              <Panel title={`${translate("Brand sales")} · ${label}`} src="QAR">
                <BrandList brands={c.brands} />
              </Panel>

              <Suspense fallback={<PanelSkeleton height={160} />}>
                <ArAgingPanel arPromise={arPromise!} language={language} />
              </Suspense>

              <Suspense fallback={<PanelSkeleton height={180} />}>
                <PendingOrdersPanel
                  arPromise={arPromise!}
                  customerId={c.id}
                  customerName={c.name}
                  pending={pending}
                  m={m}
                  rawYear={rawYear}
                  g={group}
                  language={language}
                />
              </Suspense>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: OVERDUE & CREDIT */}
      {tab === "credit" && (
        <>
          <Suspense
            fallback={
              <div className="kpis">
                <KpiSkeleton /><KpiSkeleton /><KpiSkeleton /><KpiSkeleton />
              </div>
            }
          >
            <CreditKpis owingPromise={owingPromise!} customerCount={d.customerCount} language={language} />
          </Suspense>

          <Suspense fallback={<PanelSkeleton height={320} />}>
            <OutstandingPanel owingPromise={owingPromise!} group={group} language={language} />
          </Suspense>
        </>
      )}
    </>
  );
}
