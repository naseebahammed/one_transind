"use client";

import { useMemo, useState } from "react";
import {
  AR_BUCKETS,
  AR_COLORS,
  COVER_STATUSES,
  DOC_EXPIRY_BUCKETS,
  DOC_EXPIRY_COLORS,
  EXPIRY_BUCKETS,
  MONTH_NAMES,
  PALETTE,
  arBucketIndex,
  coverStatusOf,
  docExpiryBucket,
  expiryBucketOf,
  formatCompact,
  formatDmy,
  formatNumber,
  formatPercent,
  monthLabel,
} from "../../_lib/format";
import type { OtherData, SalesData } from "../../_lib/types";
import { ChartCanvas } from "../ChartCanvas";
import { DataTable, numCol, type TableColumn } from "../DataTable";
import { HeatmapTable } from "../HeatmapTable";
import { KpiGrid } from "../KpiGrid";

function daysDiffFrom(baseIso: string, targetIso: string | null): number | null {
  if (!targetIso) return null;
  const base = new Date(`${baseIso}T00:00:00`);
  const target = new Date(`${targetIso}T00:00:00`);
  if (Number.isNaN(base.getTime()) || Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - base.getTime()) / 864e5);
}

function DayTag({ days }: { days: number | null }) {
  if (days == null) return <span className="tag t-gry">n/a</span>;
  if (days < 0) return <span className="tag t-red">Expired {-days}d</span>;
  if (days <= 30) return <span className="tag t-red">{days}d</span>;
  if (days <= 90) return <span className="tag t-amb">{days}d</span>;
  return <span className="tag t-grn">{days}d</span>;
}

const isYes = (x: string | null | undefined) => /^Y/i.test(x ?? "");

const STOCK_AGEING_BUCKET_OPTIONS: Record<string, unknown> = {
  scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v: number) => formatCompact(v) } } },
};

const STOCK_AGEING_BRAND_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
};

const STOCK_POS_STATUS_OPTIONS: Record<string, unknown> = {
  plugins: { legend: { display: false } },
};

const STOCK_POS_BRAND_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  plugins: { legend: { display: false } },
  scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
};

const STOCK_POS_CO_OPTIONS: Record<string, unknown> = {
  plugins: {
    legend: { display: true, position: "right" },
    tooltip: { callbacks: { label: (c: { label: string; raw: number }) => `${c.label}: ${formatNumber(c.raw)}` } },
  },
};

const AR_BUCKET_OPTIONS: Record<string, unknown> = {
  scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v: number) => formatCompact(v) } } },
};

const AR_GROUP_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  scales: { x: { stacked: true, ticks: { callback: (v: number) => formatCompact(v) } }, y: { stacked: true, grid: { display: false } } },
};

const AR_OVERDUE_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  plugins: { legend: { display: false } },
  scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false } } },
};

const TTD_TOP_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  plugins: { legend: { display: false } },
  scales: { x: { ticks: { callback: (v: number) => formatCompact(v) } }, y: { grid: { display: false }, ticks: { font: { size: 10 } } } },
};

const TTD_MONTHLY_OPTIONS: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) } },
    y1: { position: "right", grid: { display: false }, ticks: { callback: (v: number) => formatCompact(v) } },
    x: { grid: { display: false } },
  },
};

const TTD_PICK_OPTIONS: Record<string, unknown> = {
  scales: {
    y: { ticks: { callback: (v: number) => formatCompact(v) } },
    y1: { position: "right", grid: { display: false } },
    x: { grid: { display: false } },
  },
};

const FLEET_STATUS_OPTIONS: Record<string, unknown> = {
  plugins: { legend: { display: true, position: "right" } },
};

const FLEET_DIV_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  scales: { x: { stacked: true }, y: { stacked: true, grid: { display: false } } },
};

const FLEET_NO_LEGEND_NO_X_GRID: Record<string, unknown> = {
  plugins: { legend: { display: false } },
  scales: { x: { grid: { display: false } } },
};

const FLEET_DOCS_OPTIONS: Record<string, unknown> = {
  scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true } },
};

const FLEET_MAKE_OPTIONS: Record<string, unknown> = {
  indexAxis: "y",
  plugins: { legend: { display: false } },
  scales: { y: { grid: { display: false } } },
};

const EXPIRY_BUCKET_LABELS = ["Expired", ...EXPIRY_BUCKETS.map((b) => b[2])] as const;
const EXPIRY_BUCKET_INDEX = new Map<string, number>(EXPIRY_BUCKET_LABELS.map((b, i) => [b, i]));
const COVER_STATUS_INDEX = new Map<string, number>(COVER_STATUSES.map((s, i) => [s, i]));
const DOC_EXPIRY_INDEX = new Map<string, number>(DOC_EXPIRY_BUCKETS.map((b, i) => [b, i]));

interface ArLine {
  idx: number;
  ac: string;
  name: string;
  grp: string;
  sv: string;
  tl: string;
  acct: string;
  stop: string;
  disp: string;
  lim: number;
  ldays: number;
  pdc: number;
  doc: string;
  due: string;
  dd: number;
  no: string;
  bal: number;
  lg: number;
  lp: string;
  lt: string;
  b: number;
}

interface ArAccountSummary {
  ac: string;
  name: string;
  grp: string;
  tl: string;
  sv: string;
  stop: string;
  lim: number;
  ldays: number;
  pdc: number;
  lg: number;
  lp: string;
  lt: string;
  bk: number[];
  bal: number;
  maxd: number;
  inv: number;
  disp: string;
}

function groupArAccounts(rows: ArLine[]): ArAccountSummary[] {
  const m = new Map<string, ArAccountSummary>();
  for (const o of rows) {
    let a = m.get(o.ac);
    if (!a) {
      a = {
        ac: o.ac,
        name: o.name,
        grp: o.grp,
        tl: o.tl,
        sv: o.sv,
        stop: o.stop,
        lim: o.lim,
        ldays: o.ldays,
        pdc: o.pdc,
        lg: o.lg,
        lp: o.lp,
        lt: o.lt,
        bk: new Array<number>(8).fill(0),
        bal: 0,
        maxd: -1e9,
        inv: 0,
        disp: "",
      };
      m.set(o.ac, a);
    }
    a.bk[o.b] += o.bal;
    a.bal += o.bal;
    if (o.dd > a.maxd) a.maxd = o.dd;
    a.inv++;
    if (o.disp) a.disp = "Y";
  }
  return [...m.values()];
}

// ---------- 12. STOCK AGEING ----------
export function StockAgeingTab({ other }: { other: OtherData }) {
  const snaps = other.ageing;
  const [snapDate, setSnapDate] = useState<string>(() => snaps[snaps.length - 1]?.date ?? "");
  const [secFilter, setSecFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [bucketFilter, setBucketFilter] = useState("");
  const [remkFilter, setRemkFilter] = useState("");

  const cur = useMemo(() => snaps.find((s) => s.date === snapDate) ?? snaps[0] ?? null, [snaps, snapDate]);

  const baseData = useMemo(() => {
    if (!cur) return null;
    const sectionSet = new Set<string>();
    const brandSet = new Set<string>();
    const base = cur.rows.map((r, idx) => {
      const tp = r[10];
      const cost = r[11];
      const rate = r[16];
      const rem = r[14];
      const uc = tp && cost != null ? cost / tp : null;
      const clear = rate > 0 && tp ? tp / rate : Number.NaN;
      const risk =
        tp == null || cost == null
          ? "n/a"
          : rate <= 0
            ? "No recent sales"
            : clear > rem
              ? "At risk"
              : clear > 0.7 * rem
                ? "Watch"
                : "OK";
      const unsold = tp && uc != null ? (rate > 0 ? Math.max(0, tp - rate * Math.max(rem, 0)) : tp) * uc : 0;
      sectionSet.add(r[0]);
      brandSet.add(r[3]);
      return {
        idx,
        sec: r[0],
        ic: r[1],
        desc: r[2],
        brand: r[3],
        pk: r[4],
        cat: r[5],
        loc: r[6],
        ctn: r[7],
        otr: r[8],
        pcs: r[9],
        tp,
        cost,
        est: r[12],
        exp: r[13],
        rem,
        remk: r[15],
        isReturn: /RETURN/i.test(r[15]),
        rate,
        par: r[17],
        clear,
        risk,
        unsold,
        bk: expiryBucketOf(rem),
      };
    });
    return {
      base,
      sections: [...sectionSet].sort(),
      brands: [...brandSet].sort(),
    };
  }, [cur]);

  const computed = useMemo(() => {
    if (!baseData) return null;
    const { base, sections, brands } = baseData;
    const rows = base.filter(
      (o) =>
        (!secFilter || o.sec === secFilter) &&
        (!brandFilter || o.brand === brandFilter) &&
        (!bucketFilter || o.bk === bucketFilter) &&
        (!remkFilter || (remkFilter === "MR" ? o.isReturn : !o.isReturn)),
    );

    let tv = 0;
    let weightedNum = 0;
    let retCost = 0;
    let exp30 = 0;
    let exp60 = 0;
    let exp90 = 0;
    let unsoldTotal = 0;
    const uniqueItemSet = new Set<string>();
    const secBuckets = new Map<string, Float64Array>();
    for (const s of sections) secBuckets.set(s, new Float64Array(EXPIRY_BUCKET_LABELS.length));
    const brandMap = new Map<string, number>();
    const expMonthSet = new Set<string>();
    const hm = new Map<string, number>();

    for (const o of rows) {
      const c = o.cost ?? 0;
      tv += c;
      weightedNum += (o.rem ?? 0) * c;
      if (o.isReturn) retCost += c;
      if (o.rem <= 30) exp30 += c;
      else if (o.rem <= 60) exp60 += c;
      else if (o.rem <= 90) exp90 += c;
      unsoldTotal += o.unsold;
      uniqueItemSet.add(o.ic);

      const bi = EXPIRY_BUCKET_INDEX.get(o.bk);
      const sb = secBuckets.get(o.sec);
      if (bi !== undefined && sb) sb[bi] += c;

      brandMap.set(o.brand, (brandMap.get(o.brand) ?? 0) + c);
      if (o.exp) {
        const ym = o.exp.slice(0, 7);
        expMonthSet.add(ym);
        const key = `${o.brand}|${ym}`;
        hm.set(key, (hm.get(key) ?? 0) + c);
      }
    }

    const weightedDays = rows.length ? weightedNum / (tv || 1) : Number.NaN;
    const bucketChart = {
      labels: [...EXPIRY_BUCKET_LABELS],
      datasets: sections.map((s, k) => ({
        label: s,
        backgroundColor: PALETTE[k % PALETTE.length],
        data: Array.from(secBuckets.get(s)!),
      })),
    };

    const sortedBrands = [...brandMap.entries()].sort((a, b) => b[1] - a[1]);
    const topBrands = sortedBrands.slice(0, 15);
    const brandChart = {
      labels: topBrands.map((x) => x[0]),
      datasets: [{ label: "Cost", data: topBrands.map((x) => x[1]), backgroundColor: "#d64545" }],
    };

    const expMonths = [...expMonthSet].sort();
    const heatRows = sortedBrands
      .map(([b]) => ({ label: b, values: expMonths.map((m) => hm.get(`${b}|${m}`) ?? 0) }))
      .sort((a, b) => b.values.reduce((x, y) => x + y, 0) - a.values.reduce((x, y) => x + y, 0))
      .slice(0, 30);

    return {
      sections,
      brands,
      rows,
      tv,
      uniqueItems: uniqueItemSet.size,
      exp30,
      exp60,
      exp90,
      weightedDays,
      retCost,
      unsoldTotal,
      bucketChart,
      brandChart,
      heatCols: expMonths.map((m) => `${MONTH_NAMES[Number(m.slice(5)) - 1]}-${m.slice(2, 4)}`),
      heatRows,
    };
  }, [baseData, secFilter, brandFilter, bucketFilter, remkFilter]);

  if (!cur || !computed) {
    return <div className="note">No stock ageing files found.</div>;
  }

  return (
    <div>
      <div className="note">
        <b>Stock ageing report as of {formatDmy(cur.date)}</b> (source:{" "}
        {cur.source === "database" ? "live database — app.stock_expiry" : "JSON snapshot"}).
      </div>
      <div className="ctl">
        <label>
          Snapshot
          <select value={cur.date} onChange={(e) => setSnapDate(e.target.value)}>
            {snaps.map((s) => (
              <option key={s.date} value={s.date}>
                {formatDmy(s.date)} {s.source === "database" ? "(DB)" : "(JSON)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Section
          <select value={secFilter} onChange={(e) => setSecFilter(e.target.value)}>
            <option value="">All</option>
            {computed.sections.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Brand
          <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
            <option value="">All</option>
            {computed.brands.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <label>
          Expiry bucket
          <select value={bucketFilter} onChange={(e) => setBucketFilter(e.target.value)}>
            <option value="">All</option>
            {EXPIRY_BUCKETS.map((b) => (
              <option key={b[2]} value={b[2]}>{b[2]}</option>
            ))}
          </select>
        </label>
        <label>
          Source
          <select value={remkFilter} onChange={(e) => setRemkFilter(e.target.value)}>
            <option value="">All</option>
            <option value="MR">Market / Talabat returns</option>
            <option value="OT">Other stock</option>
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Stock under ageing (cost)", value: formatCompact(computed.tv), sub: formatNumber(computed.tv) },
          { label: "Lines / items", value: formatNumber(computed.rows.length), sub: `${formatNumber(computed.uniqueItems)} unique items` },
          { label: "Expiring ≤ 30 days", value: formatCompact(computed.exp30), tone: "neg" },
          { label: "Expiring 31-60 days", value: formatCompact(computed.exp60) },
          { label: "Expiring 61-90 days", value: formatCompact(computed.exp90) },
          { label: "Value-weighted days left", value: Number.isFinite(computed.weightedDays) ? `${Math.round(computed.weightedDays)} d` : "–" },
          { label: "From market returns", value: formatCompact(computed.retCost), sub: formatPercent(computed.tv ? computed.retCost / computed.tv : Number.NaN) },
          { label: "Est. unsold at expiry", value: formatCompact(computed.unsoldTotal), sub: "if sales continue at 90-day rate", tone: "neg" },
        ]}
      />

      <div className="grid">
        <div className="card">
          <h3>Cost by expiry bucket &amp; section</h3>
          <ChartCanvas type="bar" data={computed.bucketChart} options={STOCK_AGEING_BUCKET_OPTIONS} />
        </div>
        <div className="card">
          <h3>Top 15 brands by cost under ageing</h3>
          <ChartCanvas type="bar" data={computed.brandChart} options={STOCK_AGEING_BRAND_OPTIONS} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Expiry month × brand — cost</h3>
        <HeatmapTable title="Brand" columns={computed.heatCols} rows={computed.heatRows} />
      </div>

      <div className="card">
        <h3>
          Ageing lines{" "}
          <span className="note">
            — Risk: days to clear = qty ÷ avg daily sales (last 90 days); At risk if it exceeds days remaining, Watch if &gt;70% of it.
          </span>
        </h3>
        <DataTable
          columns={(n) => [
            { header: "Section", left: true, value: (o) => o.sec },
            { header: "Code", left: true, value: (o) => o.ic },
            { header: "Parent", left: true, value: (o) => o.par, render: (o) => (o.par === o.ic ? "" : o.par) },
            { header: "Item", left: true, value: (o) => o.desc },
            { header: "Brand", left: true, value: (o) => o.brand },
            { header: "Pack", left: true, value: (o) => o.pk },
            { header: "Loc", left: true, value: (o) => o.loc },
            n("CTN", (o) => o.ctn),
            n("OTR", (o) => o.otr),
            n("PCS", (o) => o.pcs),
            n("Total pcs", (o) => o.tp ?? Number.NaN),
            n("Cost value", (o) => o.cost ?? Number.NaN, (x, o) => `${formatNumber(x)}${o.est ? "*" : ""}`),
            { header: "Expiry date", value: (o) => o.exp ?? "", render: (o) => formatDmy(o.exp) },
            {
              header: "Days left",
              value: (o) => o.rem,
              render: (o) => <span className={o.rem <= 30 ? "neg" : o.rem <= 60 ? "warn" : undefined}>{o.rem}</span>,
            },
            { header: "Remarks", left: true, value: (o) => o.remk },
            n("Avg daily sales (pcs)", (o) => o.rate, (x) => (x ? x.toFixed(1) : "0")),
            n("Days to clear", (o) => o.clear, (x) => (Number.isFinite(x) ? Math.round(x) : "–")),
            {
              header: "Risk",
              value: (o) => o.risk,
              render: (o) => {
                const cls = o.risk === "OK" ? "t-grn" : o.risk === "Watch" ? "t-amb" : o.risk === "n/a" ? "t-gry" : "t-red";
                return <span className={`tag ${cls}`}>{o.risk}</span>;
              },
            },
            n("Est. unsold value", (o) => o.unsold),
          ]}
          rows={computed.rows}
          rowKey={(o) => `${o.ic}-${o.idx}`}
          searchText={(o) => `${o.ic} ${o.par} ${o.desc} ${o.brand} ${o.sec} ${o.remk}`}
          defaultSortCol={13}
          defaultSortDir={1}
          limit={500}
          footer="* estimated cost."
        />
      </div>
    </div>
  );
}

// ---------- 13. STOCK POSITION ----------
export function StockPositionTab({ other }: { other: OtherData }) {
  const [co, setCo] = useState("");
  const [brand, setBrand] = useState("");
  const [status, setStatus] = useState("");
  const [link, setLink] = useState(true);
  const [pick, setPick] = useState<string | null>(null);

  const basePosition = useMemo(() => {
    const companySet = new Set<string>();
    const brandSet = new Set<string>();
    const lines = other.stock.map((r) => {
      companySet.add(r[3]);
      brandSet.add(r[2]);
      return {
        ic: r[0],
        desc: r[1],
        brand: r[2],
        co: r[3],
        typ: r[4],
        par: r[5],
        pdesc: r[6],
        q: r[7],
        al: r[8],
        val: r[9],
        rate: r[10],
      };
    });

    const fam = new Map<
      string,
      {
        key: string;
        code: string;
        desc: string;
        brand: string;
        co: string;
        q: number;
        al: number;
        val: number;
        rate: number;
        rateP: number;
        kids: typeof lines;
      }
    >();

    for (const l of lines) {
      const key = `${link ? l.par : l.ic}|${l.co}`;
      let f = fam.get(key);
      if (!f) {
        f = { key, code: link ? l.par : l.ic, desc: link ? l.pdesc : l.desc, brand: l.brand, co: l.co, q: 0, al: 0, val: 0, rate: 0, rateP: 0, kids: [] };
        fam.set(key, f);
      }
      f.q += l.q;
      f.al += l.al;
      f.val += l.val;
      f.rate += l.rate;
      if (l.ic === l.par) f.rateP += l.rate;
      f.kids.push(l);
    }

    const rows = [...fam.values()].map((o) => {
      const cover = o.rate > 0 ? o.q / o.rate : Number.NaN;
      return {
        ...o,
        n: o.kids.length,
        cover,
        st: coverStatusOf(o.q, o.rate, cover),
        moved: link && o.kids.length > 1 && o.rate > 0 && o.rateP <= 0,
      };
    });

    return {
      lines,
      rows,
      companies: [...companySet].sort(),
      brands: [...brandSet].sort(),
    };
  }, [other.stock, link]);

  const computed = useMemo(() => {
    const { lines, rows, companies, brands } = basePosition;
    const filtered = rows.filter(
      (o) => (!co || o.co === co) && (!brand || o.brand === brand) && (!status || o.st === status),
    );

    let unlinkedNoSales = 0;
    for (const l of lines) {
      if ((!co || l.co === co) && (!brand || l.brand === brand) && l.q > 0 && l.rate <= 0) {
        unlinkedNoSales += l.val;
      }
    }

    let tv = 0;
    let totalQty = 0;
    let totalAlloc = 0;
    let totalCodes = 0;
    let movedCount = 0;
    let movedVal = 0;
    let linkedNoSales = 0;
    let over180 = 0;
    const statusTotals = new Float64Array(COVER_STATUSES.length);
    const bm = new Map<string, number>();
    const dm = new Map<string, { d: string; val: number; q: number; n: number }>();

    for (const o of filtered) {
      tv += o.val;
      totalQty += o.q;
      totalAlloc += o.al;
      totalCodes += o.n;
      if (o.moved) {
        movedCount++;
        movedVal += o.val;
      }
      if (o.st === "No recent sales") linkedNoSales += o.val;
      else if (o.st === ">180 d") over180 += o.val;

      const si = COVER_STATUS_INDEX.get(o.st);
      if (si !== undefined) statusTotals[si] += o.val;

      bm.set(o.brand, (bm.get(o.brand) ?? 0) + o.val);
      const a = dm.get(o.co) ?? { d: o.co, val: 0, q: 0, n: 0 };
      a.val += o.val;
      a.q += o.q;
      a.n++;
      dm.set(o.co, a);
    }

    const statusChart = {
      labels: [...COVER_STATUSES],
      datasets: [
        {
          label: "Stock value",
          backgroundColor: ["#1f9d55", "#5aa02c", "#e1c11a", "#e19a1a", "#d64545", "#7a8a99", "#c2569b"],
          data: Array.from(statusTotals),
        },
      ],
    };

    const topBrands = [...bm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    const brandChart = {
      labels: topBrands.map((x) => x[0]),
      datasets: [{ label: "Value", data: topBrands.map((x) => x[1]), backgroundColor: "#2f5fd0" }],
    };

    const coList = [...dm.values()];
    const coChart = {
      labels: coList.map((x) => x.d),
      datasets: [{ data: coList.map((x) => x.val), backgroundColor: [...PALETTE] }],
    };

    return {
      companies,
      brands,
      rows,
      filtered,
      tv,
      totalQty,
      totalAlloc,
      totalCodes,
      movedCount,
      movedVal,
      unlinkedNoSales,
      linkedNoSales,
      over180,
      statusChart,
      brandChart,
      coList,
      coChart,
    };
  }, [basePosition, co, brand, status]);

  const pickedRow = useMemo(() => computed.rows.find((r) => r.key === pick) ?? null, [computed.rows, pick]);

  return (
    <div>
      <div className="note">
        <b>Stock position</b>: {other.stockFile} (as of <b>{formatDmy(other.stockDate)}</b>). {other.stockCover}.
      </div>
      <div className="ctl">
        <label>
          Company
          <select value={co} onChange={(e) => { setCo(e.target.value); setPick(null); }}>
            <option value="">All</option>
            {computed.companies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label>
          Brand
          <select value={brand} onChange={(e) => { setBrand(e.target.value); setPick(null); }}>
            <option value="">All</option>
            {computed.brands.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        <label>
          Cover status
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPick(null); }}>
            <option value="">All</option>
            {COVER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label>
          Codes
          <select value={link ? "1" : "0"} onChange={(e) => { setLink(e.target.value === "1"); setPick(null); }}>
            <option value="1">Linked (parent + child on one line)</option>
            <option value="0">Separate item codes</option>
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Stock value (cost)", value: formatCompact(computed.tv), sub: formatNumber(computed.tv) },
          { label: "Current qty (pcs)", value: formatCompact(computed.totalQty), sub: `allocated ${formatCompact(computed.totalAlloc)}` },
          { label: link ? "Parent-code lines" : "Item lines", value: formatNumber(computed.filtered.length), sub: `${formatNumber(computed.totalCodes)} item codes` },
          { label: "Parent has no sales, child does", value: formatNumber(computed.movedCount), sub: `${formatCompact(computed.movedVal)} stock – wrongly "no sales" if unlinked` },
          { label: "No recent sales (linked)", value: formatCompact(computed.linkedNoSales), sub: `${formatPercent(computed.tv ? computed.linkedNoSales / computed.tv : Number.NaN)} of stock · unlinked would show ${formatCompact(computed.unlinkedNoSales)}`, tone: "neg" },
          { label: "Over 180 days cover", value: formatCompact(computed.over180), sub: `${formatPercent(computed.tv ? computed.over180 / computed.tv : Number.NaN)} of stock`, tone: "neg" },
        ]}
      />

      <div className="grid">
        <div className="card">
          <h3>Stock value by cover status</h3>
          <ChartCanvas type="bar" data={computed.statusChart} options={STOCK_POS_STATUS_OPTIONS} />
        </div>
        <div className="card">
          <h3>Top 15 brands by stock value</h3>
          <ChartCanvas type="bar" data={computed.brandChart} options={STOCK_POS_BRAND_OPTIONS} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>Stock value by company</h3>
          <ChartCanvas type="doughnut" data={computed.coChart} options={STOCK_POS_CO_OPTIONS} />
        </div>
        <div className="card">
          <h3>Company summary</h3>
          <DataTable
            columns={(n) => [
              { header: "Company", left: true, value: (x) => x.d },
              n("Value", (x) => x.val),
              n("Qty (pcs)", (x) => x.q),
              n("Lines", (x) => x.n),
            ]}
            rows={computed.coList}
            rowKey={(x) => x.d}
            searchable={false}
            defaultSortCol={1}
          />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>
          {link ? "Parent code lines" : "Items"}{" "}
          <span className="note">— cover days = current qty ÷ avg daily sales (pcs, last 90 days, all child codes). Click a row to see parent and child codes.</span>
        </h3>
        <DataTable
          columns={(n) => [
            { header: link ? "Parent code" : "Code", left: true, value: (o) => o.code },
            { header: "Item", left: true, value: (o) => o.desc },
            { header: "Brand", left: true, value: (o) => o.brand },
            { header: "Company", left: true, value: (o) => o.co },
            n("# codes", (o) => o.n, (x) => x),
            n("Current qty", (o) => o.q),
            n("Alloc qty", (o) => o.al),
            n("Value", (o) => o.val),
            n("Avg daily sales (pcs)", (o) => o.rate, (x) => (x ? x.toFixed(1) : "0")),
            n("Cover days", (o) => o.cover, (x) => (Number.isFinite(x) ? Math.round(x) : "–")),
            {
              header: "Status",
              left: true,
              value: (o) => o.st,
              render: (o) => (
                <>
                  {o.st}
                  {o.moved && (
                    <>
                      {" "}
                      <span className="tag t-amb" title="Parent code has no sales; child/promo codes carry the sales">
                        sales on child
                      </span>
                    </>
                  )}
                </>
              ),
            },
          ]}
          rows={computed.filtered}
          rowKey={(o) => o.key}
          searchText={(o) => `${o.code} ${o.desc} ${o.brand} ${o.kids.map((k) => `${k.ic} ${k.desc}`).join(" ")}`}
          defaultSortCol={7}
          limit={500}
          onRowClick={(o) => setPick(o.key)}
          isSelected={(o) => pick === o.key}
        />
      </div>

      <div className="card">
        <h3>
          {pickedRow
            ? `${link ? "Parent" : "Item"} ${pickedRow.code} — ${pickedRow.desc} · ${pickedRow.co}`
            : "Select a line to see its parent and child codes"}
        </h3>
        {pickedRow && (
          <DataTable
            columns={(n) => [
              { header: "Code", left: true, value: (l) => l.ic },
              { header: "Item", left: true, value: (l) => l.desc },
              {
                header: "Role",
                left: true,
                value: (l) => (l.ic === l.par ? "Parent" : "Child"),
                render: (l) =>
                  l.ic === l.par ? <span className="tag t-gry">Parent</span> : <span className="tag t-amb">Child</span>,
              },
              { header: "Type", left: true, value: (l) => l.typ },
              n("Current qty", (l) => l.q),
              n("Alloc qty", (l) => l.al),
              n("Value", (l) => l.val),
              n("Avg daily sales (pcs)", (l) => l.rate, (x) => (x ? x.toFixed(1) : "0")),
              n("Cover days", (l) => (l.rate > 0 ? l.q / l.rate : Number.NaN), (x) => (Number.isFinite(x) ? Math.round(x) : "–")),
            ]}
            rows={pickedRow.kids}
            rowKey={(l, i) => `${l.ic}-${i}`}
            searchable={false}
            defaultSortCol={6}
          />
        )}
      </div>
    </div>
  );
}

// ---------- 14. AR AGEING ----------
export function ArAgeingTab({ other }: { other: OtherData }) {
  const [grp, setGrp] = useState("");
  const [tl, setTl] = useState("");
  const [acct, setAcct] = useState("");
  const [view, setView] = useState<"reg" | "legal" | "all">("reg");
  const [pickAcc, setPickAcc] = useState<string | null>(null);
  const [pickLegal, setPickLegal] = useState<string | null>(null);

  const { all, filterOpts } = useMemo(() => {
    const groupSet = new Set<string>();
    const tlSet = new Set<string>();
    const acctSet = new Set<string>();
    const list: ArLine[] = other.ar.map((r, idx) => {
      const tlVal = r[4] || "(none)";
      const acctVal = r[5] || "(none)";
      groupSet.add(r[2]);
      tlSet.add(tlVal);
      acctSet.add(acctVal);
      return {
        idx,
        ac: r[0],
        name: r[1],
        grp: r[2],
        sv: r[3],
        tl: tlVal,
        acct: acctVal,
        stop: r[6],
        disp: r[7],
        lim: r[8],
        ldays: r[9],
        pdc: r[10],
        doc: r[11],
        due: r[12],
        dd: r[13],
        no: r[14],
        bal: r[15],
        lg: r[16],
        lp: r[17],
        lt: r[18],
        b: arBucketIndex(r[13]),
      };
    });
    return {
      all: list,
      filterOpts: {
        groups: [...groupSet].sort(),
        teamLeads: [...tlSet].sort(),
        accountants: [...acctSet].sort(),
      },
    };
  }, [other.ar]);

  const computed = useMemo(() => {
    const f: ArLine[] = [];
    const reg: ArLine[] = [];
    const leg: ArLine[] = [];
    let T = 0;
    let TR = 0;
    let TL = 0;
    let OD = 0;
    let wdNum = 0;

    const bkR = new Array<number>(8).fill(0);
    const bkL = new Array<number>(8).fill(0);
    const nR = new Array<number>(8).fill(0);
    const nL = new Array<number>(8).fill(0);
    const aR = Array.from({ length: 8 }, () => new Set<string>());
    const lm = new Map<string, { lp: string; lt: string; accs: Set<string>; inv: number; bk: number[]; bal: number; old: string }>();

    for (const o of all) {
      if ((grp && o.grp !== grp) || (tl && o.tl !== tl) || (acct && o.acct !== acct)) continue;
      f.push(o);
      T += o.bal;
      if (o.lg) {
        leg.push(o);
        TL += o.bal;
        bkL[o.b] += o.bal;
        nL[o.b]++;

        let lpEntry = lm.get(o.lp);
        if (!lpEntry) {
          lpEntry = { lp: o.lp, lt: o.lt, accs: new Set(), inv: 0, bk: new Array<number>(8).fill(0), bal: 0, old: "9999" };
          lm.set(o.lp, lpEntry);
        }
        lpEntry.accs.add(o.ac);
        lpEntry.inv++;
        lpEntry.bk[o.b] += o.bal;
        lpEntry.bal += o.bal;
        if (o.doc && o.doc < lpEntry.old) lpEntry.old = o.doc;
      } else {
        reg.push(o);
        TR += o.bal;
        if (o.dd > 0) {
          OD += o.bal;
          wdNum += o.dd * o.bal;
        }
        bkR[o.b] += o.bal;
        nR[o.b]++;
        aR[o.b].add(o.ac);
      }
    }

    const v = view === "all" ? f : view === "legal" ? leg : reg;

    const alR = groupArAccounts(reg);
    const al = view === "reg" ? alR : groupArAccounts(v);
    let stopCount = 0;
    let stopV = 0;
    let overLimitCount = 0;
    let pdcTotal = 0;
    for (const a of alR) {
      if (a.stop !== "Credit Allowed") {
        stopCount++;
        stopV += a.bal;
      }
      if (a.lim > 0 && a.bal > a.lim) overLimitCount++;
      pdcTotal += a.pdc;
    }

    const wd = TR ? wdNum / TR : 0;
    const o90 = bkR[4] + bkR[5] + bkR[6] + bkR[7];
    const bucketTable = AR_BUCKETS.map((b, i) => ({ i, b, reg: bkR[i], nr: nR[i], ac: aR[i].size, leg: bkL[i], nl: nL[i] }));
    const legalParties = [...lm.values()].map((a) => ({ ...a, n: a.accs.size }));

    // Single pass over v computes group totals, group x bucket matrix, team-lead summary, and salesman summary.
    const gm = new Map<string, number>();
    const groupBuckets = new Map<string, Float64Array>();
    const tlMap = new Map<string, { k: string; bal: number; od: number; acc: Set<string> }>();
    const svMap = new Map<string, { k: string; bal: number; od: number; acc: Set<string> }>();

    for (const o of v) {
      gm.set(o.grp, (gm.get(o.grp) ?? 0) + o.bal);
      let gb = groupBuckets.get(o.grp);
      if (!gb) {
        gb = new Float64Array(8);
        groupBuckets.set(o.grp, gb);
      }
      gb[o.b] += o.bal;

      let tlAgg = tlMap.get(o.tl);
      if (!tlAgg) {
        tlAgg = { k: o.tl, bal: 0, od: 0, acc: new Set() };
        tlMap.set(o.tl, tlAgg);
      }
      tlAgg.bal += o.bal;
      if (o.dd > 0) tlAgg.od += o.bal;
      tlAgg.acc.add(o.ac);

      const svKey = o.sv || "(none)";
      let svAgg = svMap.get(svKey);
      if (!svAgg) {
        svAgg = { k: svKey, bal: 0, od: 0, acc: new Set() };
        svMap.set(svKey, svAgg);
      }
      svAgg.bal += o.bal;
      if (o.dd > 0) svAgg.od += o.bal;
      svAgg.acc.add(o.ac);
    }

    const topGroups = [...gm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map((x) => x[0]);
    const groupChart = {
      labels: topGroups,
      datasets: AR_BUCKETS.map((b, i) => ({
        label: b,
        backgroundColor: AR_COLORS[i],
        data: topGroups.map((g) => groupBuckets.get(g)?.[i] ?? 0),
      })),
    };

    const topOverdue = al
      .map((a) => ({ ...a, od: a.bk[1] + a.bk[2] + a.bk[3] + a.bk[4] + a.bk[5] + a.bk[6] + a.bk[7] }))
      .sort((a, b) => b.od - a.od)
      .slice(0, 15);
    const overdueChart = {
      labels: topOverdue.map((a) => a.name.split(" ").slice(0, 3).join(" ")),
      datasets: [{ label: "Overdue", data: topOverdue.map((a) => a.od), backgroundColor: "#d64545" }],
    };

    const byTeamLead = [...tlMap.values()].map((a) => ({ k: a.k, bal: a.bal, od: a.od, n: a.acc.size }));
    const bySalesman = [...svMap.values()].map((a) => ({ k: a.k, bal: a.bal, od: a.od, n: a.acc.size }));

    return {
      v,
      reg,
      leg,
      T,
      TR,
      TL,
      OD,
      bkR,
      bkL,
      o90,
      wd,
      alR,
      al,
      stopCount,
      stopV,
      overLimitCount,
      pdcTotal,
      bucketTable,
      legalParties,
      bucketChart: {
        labels: [...AR_BUCKETS],
        datasets: [
          { label: "Regular", data: bkR, backgroundColor: "#2f5fd0" },
          { label: "Legal cases", data: bkL, backgroundColor: "#d64545" },
        ],
      },
      groupChart,
      overdueChart,
      byTeamLead,
      bySalesman,
    };
  }, [all, grp, tl, acct, view]);

  // Keep row-selection drill-downs outside the main 44k-row memo so clicking a row is instant.
  const legalAccounts = useMemo(
    () => (pickLegal ? groupArAccounts(computed.leg.filter((o) => o.lp === pickLegal)) : []),
    [computed.leg, pickLegal],
  );
  const pickedInvoices = useMemo(
    () => (pickAcc ? computed.v.filter((o) => o.ac === pickAcc) : []),
    [computed.v, pickAcc],
  );

  const summaryCols = (header: string): TableColumn<{ k: string; bal: number; od: number; n: number }>[] => [
    { header, left: true, value: (a) => a.k },
    numCol("Receivable", (a) => a.bal),
    numCol("Overdue", (a) => a.od, (x) => (Number.isFinite(x) && x ? <span className="neg">{formatNumber(x)}</span> : formatNumber(x))),
    numCol("Overdue %", (a) => (a.bal ? a.od / a.bal : Number.NaN), (x) => formatPercent(x)),
    numCol("Accounts", (a) => a.n),
  ];

  return (
    <div>
      <div className="note">
        <b>Trading &amp; Distribution – Receivables ageing</b> from <i>{other.arFile}</i>: {formatNumber(all.length)} open
        items, latest document {formatDmy(other.arDate)}. Legal cases are separated from regular ageing unless you select “All”.
      </div>
      <div className="ctl">
        <label>
          Group
          <select value={grp} onChange={(e) => { setGrp(e.target.value); setPickAcc(null); setPickLegal(null); }}>
            <option value="">All</option>
            {filterOpts.groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label>
          Team lead
          <select value={tl} onChange={(e) => { setTl(e.target.value); setPickAcc(null); setPickLegal(null); }}>
            <option value="">All</option>
            {filterOpts.teamLeads.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label>
          Accountant
          <select value={acct} onChange={(e) => { setAcct(e.target.value); setPickAcc(null); setPickLegal(null); }}>
            <option value="">All</option>
            {filterOpts.accountants.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label>
          Charts &amp; account table show
          <select value={view} onChange={(e) => { setView(e.target.value as "reg" | "legal" | "all"); setPickAcc(null); }}>
            <option value="reg">Regular (excl. legal)</option>
            <option value="legal">Legal cases only</option>
            <option value="all">All incl. legal</option>
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Total receivable", value: formatCompact(computed.T), sub: formatNumber(computed.T) },
          { label: "Legal cases", value: formatCompact(computed.TL), sub: `${formatPercent(computed.T ? computed.TL / computed.T : Number.NaN)} of total · ${computed.legalParties.length} parties`, tone: "neg" },
          { label: "Regular receivable", value: formatCompact(computed.TR), sub: formatNumber(computed.TR) },
          { label: "Regular overdue", value: formatCompact(computed.OD), sub: `${formatPercent(computed.TR ? computed.OD / computed.TR : Number.NaN)} of regular`, tone: "neg" },
          { label: "Regular not due", value: formatCompact(computed.bkR[0]), sub: formatPercent(computed.TR ? computed.bkR[0] / computed.TR : Number.NaN) },
          { label: "Regular over 90 days", value: formatCompact(computed.o90), sub: `${formatPercent(computed.TR ? computed.o90 / computed.TR : Number.NaN)} of regular`, tone: "neg" },
          { label: "Regular accounts", value: formatNumber(computed.alR.length), sub: `${formatNumber(computed.reg.length)} items` },
          { label: "Stop-credit (regular)", value: formatNumber(computed.stopCount), sub: `${formatCompact(computed.stopV)} balance`, tone: "neg" },
          { label: "Over credit limit", value: formatNumber(computed.overLimitCount), sub: "regular accounts" },
          { label: "Wtd avg days overdue", value: `${computed.wd.toFixed(1)} d`, sub: "regular" },
          { label: "PDC held", value: formatCompact(computed.pdcTotal), sub: "regular" },
        ]}
      />

      <div className="grid">
        <div className="card">
          <h3>Ageing buckets — regular vs legal</h3>
          <ChartCanvas type="bar" data={computed.bucketChart} options={AR_BUCKET_OPTIONS} />
        </div>
        <div className="card">
          <h3>Ageing bucket table</h3>
          <DataTable
            columns={(n) => [
              { header: "Bucket", left: true, value: (r) => r.i, render: (r) => r.b },
              n("Regular", (r) => r.reg),
              n("% of regular", (r) => (computed.TR ? r.reg / computed.TR : Number.NaN), (x) => formatPercent(x)),
              n("Items", (r) => r.nr),
              n("Accounts", (r) => r.ac),
              n("Legal", (r) => r.leg, (x) => (x ? <span className="neg">{formatNumber(x)}</span> : "")),
              n("Total", (r) => r.reg + r.leg),
            ]}
            rows={computed.bucketTable}
            rowKey={(r) => r.b}
            searchable={false}
            defaultSortCol={0}
            defaultSortDir={1}
            limit={8}
          />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Legal cases <span className="note">— by party; click a party for its accounts</span></h3>
        <DataTable
          columns={(n) => [
            { header: "Legal party", left: true, value: (a) => a.lp },
            {
              header: "Basis",
              left: true,
              value: (a) => a.lt,
              render: (a) => <span className={`tag ${a.lt === "Court case" ? "t-red" : "t-amb"}`}>{a.lt}</span>,
            },
            n("Accounts", (a) => a.n),
            n("Items", (a) => a.inv),
            { header: "Oldest document", value: (a) => a.old, render: (a) => formatDmy(a.old === "9999" ? "" : a.old) },
            n("Total", (a) => a.bal),
            n("% of all AR", (a) => (computed.T ? a.bal / computed.T : Number.NaN), (x) => formatPercent(x)),
            ...AR_BUCKETS.map((b, i) => numCol<(typeof computed.legalParties)[number]>(b, (a) => a.bk[i], (x) => (x ? formatNumber(x) : ""))),
          ]}
          rows={computed.legalParties}
          rowKey={(a) => a.lp}
          searchText={(a) => a.lp}
          defaultSortCol={5}
          limit={60}
          footer={`Total legal ${formatNumber(computed.TL)} (${formatPercent(computed.T ? computed.TL / computed.T : Number.NaN)} of all receivables).`}
          onRowClick={(a) => setPickLegal(a.lp)}
          isSelected={(a) => pickLegal === a.lp}
        />
        {pickLegal && legalAccounts.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <DataTable
              columns={(n) => [
                { header: "Account", left: true, value: (a) => a.ac },
                { header: "Name", left: true, value: (a) => a.name },
                { header: "Salesman", left: true, value: (a) => a.sv },
                n("Total", (a) => a.bal),
                n("Items", (a) => a.inv),
                { header: "Max days late", value: (a) => a.maxd },
                { header: "Stop status", left: true, value: (a) => a.stop },
              ]}
              rows={legalAccounts}
              rowKey={(a) => a.ac}
              searchable={false}
              defaultSortCol={3}
              limit={100}
            />
          </div>
        )}
      </div>

      <div className="grid">
        <div className="card">
          <h3>Ageing by group — top 15 ({view === "reg" ? "regular" : view === "legal" ? "legal" : "all"})</h3>
          <ChartCanvas type="bar" data={computed.groupChart} options={AR_GROUP_OPTIONS} />
        </div>
        <div className="card">
          <h3>Top 15 overdue accounts</h3>
          <ChartCanvas type="bar" data={computed.overdueChart} options={AR_OVERDUE_OPTIONS} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>Team lead — receivable &amp; overdue</h3>
          <DataTable columns={summaryCols("Team lead")} rows={computed.byTeamLead} rowKey={(a) => a.k} searchable={false} defaultSortCol={1} limit={30} />
        </div>
        <div className="card">
          <h3>Salesman — receivable &amp; overdue</h3>
          <DataTable columns={summaryCols("Salesman")} rows={computed.bySalesman} rowKey={(a) => a.k} searchText={(a) => a.k} defaultSortCol={1} limit={15} maxHeight="320px" />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Account ageing <span className="note">— click an account for its invoices</span></h3>
        <DataTable
          columns={(n) => [
            { header: "Account", left: true, value: (a) => a.ac },
            { header: "Name", left: true, value: (a) => a.name },
            { header: "Group", left: true, value: (a) => a.grp },
            { header: "Team lead", left: true, value: (a) => a.tl },
            ...AR_BUCKETS.map((b, i) => numCol<(typeof computed.al)[number]>(b, (a) => a.bk[i], (x) => (x ? formatNumber(x) : ""))),
            n("Total", (a) => a.bal),
            n("Overdue %", (a) => (a.bal ? 1 - a.bk[0] / a.bal : Number.NaN), (x) => formatPercent(x)),
            n("Max days late", (a) => a.maxd, (x) => (x > 0 ? <span className="warn">{x}</span> : x)),
            {
              header: "Credit limit",
              value: (a) => a.lim,
              render: (a) => (a.lim ? <span className={a.bal > a.lim ? "neg" : undefined}>{formatNumber(a.lim)}</span> : "–"),
            },
            n("Limit days", (a) => a.ldays),
            {
              header: "Status",
              left: true,
              value: (a) => (a.lg ? "Legal" : a.stop),
              render: (a) =>
                a.lg ? (
                  <span className="tag t-red">Legal</span>
                ) : a.stop === "Credit Allowed" ? (
                  <span className="tag t-grn">Allowed</span>
                ) : (
                  <span className="tag t-amb">{a.stop}</span>
                ),
            },
          ]}
          rows={computed.al}
          rowKey={(a) => a.ac}
          searchText={(a) => `${a.ac} ${a.name} ${a.tl} ${a.grp}`}
          defaultSortCol={12}
          onRowClick={(a) => setPickAcc(a.ac)}
          isSelected={(a) => pickAcc === a.ac}
        />
      </div>

      <div className="card">
        <h3>
          {pickAcc ? `Invoices — ${pickAcc} ${pickedInvoices[0]?.name ?? ""}` : "Select an account"}
        </h3>
        {pickAcc && (
          <DataTable
            columns={(n) => [
              { header: "Document", left: true, value: (o) => o.no },
              { header: "Doc date", value: (o) => o.doc, render: (o) => formatDmy(o.doc) },
              { header: "Due date", value: (o) => o.due, render: (o) => formatDmy(o.due) },
              n("Balance", (o) => o.bal),
              n("Days overdue", (o) => o.dd, (x) => (x > 0 ? <span className="warn">{x}</span> : x)),
              { header: "Bucket", left: true, value: (o) => o.b, render: (o) => AR_BUCKETS[o.b] },
            ]}
            rows={pickedInvoices}
            rowKey={(o) => `${o.no}-${o.idx}`}
            searchable={false}
            defaultSortCol={4}
            limit={200}
          />
        )}
      </div>
    </div>
  );
}

// ---------- 15. TTD DELIVERY TRUCKS ----------
const deliveryGroupOf = (r: string) =>
  /EGG/i.test(r) ? "Egg chiller" : /FROZEN/i.test(r) ? "Frozen items" : /NIGHT/i.test(r) ? "Night delivery (dry & NF)" : "Dry & Non-food";

export function TtdTrucksTab({ other, sales }: { other: OtherData; sales: SalesData }) {
  const nM = sales.months.length;
  const partialSet = useMemo(() => new Set(sales.partial ?? []), [sales.partial]);
  const [fromM, setFromM] = useState(() => Math.max(0, nM - 11));
  const [toM, setToM] = useState(() => nM - 1);
  const [grp, setGrp] = useState("");
  const [typ, setTyp] = useState("");
  const [pick, setPick] = useState<string | null>(null);

  const fleetByNo = useMemo(() => {
    const map = new Map<string, { status: string; year: number | null; age: number | null; dReg: number | null; dIns: number | null; gps: string | null; user: string }>();
    for (const r of other.fleet) {
      map.set(r[0], {
        status: r[1] || "n/a",
        year: r[16],
        age: r[16] ? 2026 - r[16] : null,
        dReg: daysDiffFrom(other.fleetDate, r[13]),
        dIns: daysDiffFrom(other.fleetDate, r[14]),
        gps: r[21],
        user: r[11] || "",
      });
    }
    return map;
  }, [other.fleet, other.fleetDate]);

  const computed = useMemo(() => {
    const dni = new Map(sales.drivers.map((d, i) => [d, i]));
    const per = new Map<number, number[][]>();
    for (const r of sales.k9) {
      const list = per.get(r[0]) ?? [];
      list.push(r);
      per.set(r[0], list);
    }

    const trucks = other.ttd.map((t) => {
      const fm = fleetByNo.get(t[1]);
      const di = dni.get(t[3]);
      let n = 0;
      let docs = 0;
      let cm = 0;
      let mths = 0;
      if (di != null) {
        for (const r of per.get(di) ?? []) {
          if (r[1] < fromM || r[1] > toM) continue;
          n += r[2];
          docs += r[3];
          cm += r[4];
          if (r[2] > 0) mths++;
        }
      }
      const dReg = fm?.dReg ?? null;
      const dIns = fm?.dIns ?? null;
      const exp = other.fleetExpenses?.[t[1]];
      return {
        sn: t[0],
        no: t[1],
        emp: t[2],
        drv: t[3],
        model: t[4] || "",
        type: t[5] || "",
        remark: t[6] || "",
        grp: deliveryGroupOf(t[6] || ""),
        status: fm?.status ?? "n/a",
        year: fm?.year ?? null,
        age: fm?.age ?? null,
        dReg,
        dIns,
        user: fm?.user ?? "",
        di: di ?? null,
        n,
        docs,
        avgM: mths ? n / mths : 0,
        avgInv: docs ? n / docs : Number.NaN,
        avgC: mths ? cm / mths : 0,
        worst: Math.min(dReg ?? 9999, dIns ?? 9999),
        ytdExp: exp?.total ?? 0,
        ytdFuel: exp?.fuel ?? 0,
        ytdMaint: exp?.maintenance ?? 0,
      };
    });

    const filtered = trucks.filter((o) => (!grp || o.grp === grp) && (!typ || o.type === typ));
    const active = filtered.filter((o) => o.n > 0);
    const sumN = filtered.reduce((s, o) => s + o.n, 0);
    const sumD = filtered.reduce((s, o) => s + o.docs, 0);
    const sumExp = filtered.reduce((s, o) => s + o.ytdExp, 0);
    const nm = toM - fromM + 1;
    const sorted = active.slice().sort((a, b) => b.n - a.n);

    const rm: number[] = [];
    for (let m = fromM; m <= toM; m++) rm.push(m);
    const driverSet = new Set(filtered.map((o) => o.di).filter((x): x is number => x != null));
    const mn = new Map<number, number>();
    const md = new Map<number, number>();
    for (const r of sales.k9) {
      if (!driverSet.has(r[0]) || r[1] < fromM || r[1] > toM) continue;
      mn.set(r[1], (mn.get(r[1]) ?? 0) + r[2]);
      md.set(r[1], (md.get(r[1]) ?? 0) + r[3]);
    }

    const aggBy = (kf: (o: (typeof filtered)[number]) => string) => {
      const m = new Map<string, { k: string; t: number; n: number; docs: number; act: number }>();
      for (const o of filtered) {
        const k = kf(o) || "n/a";
        const a = m.get(k) ?? { k, t: 0, n: 0, docs: 0, act: 0 };
        a.t++;
        a.n += o.n;
        a.docs += o.docs;
        if (o.n > 0) a.act++;
        m.set(k, a);
      }
      return [...m.values()];
    };

    return {
      rm,
      groups: [...new Set(trucks.map((o) => o.grp))].sort(),
      types: [...new Set(trucks.map((o) => o.type))].sort(),
      filtered,
      activeCount: active.length,
      sumN,
      sumD,
      sumExp,
      nm,
      riskCount: filtered.filter((o) => o.worst <= 30).length,
      topChart: {
        labels: sorted.slice(0, 20).map((o) => `${o.drv.split(" ").slice(0, 2).join(" ")} · ${o.no}`),
        datasets: [{ label: "Net sales delivered", data: sorted.slice(0, 20).map((o) => o.n), backgroundColor: "#2f5fd0" }],
      },
      monthlyChart: {
        labels: rm.map((m) => monthLabel(sales.months, partialSet, m)),
        datasets: [
          { label: "Net sales", data: rm.map((m) => mn.get(m) ?? 0), backgroundColor: "#12a594" },
          { type: "line", label: "Invoices", yAxisID: "y1", borderColor: "#e19a1a", backgroundColor: "#e19a1a", data: rm.map((m) => md.get(m) ?? 0) },
        ],
      },
      byGroup: aggBy((o) => o.grp),
      byType: aggBy((o) => o.type),
    };
  }, [other.ttd, other.fleetExpenses, sales.drivers, sales.k9, sales.months, fleetByNo, fromM, toM, grp, typ, partialSet]);

  const { pickedTruck, pickChart } = useMemo(() => {
    const truck = computed.filtered.find((o) => o.no === pick) ?? null;
    if (!truck) return { pickedTruck: null, pickChart: null };
    const pmn = new Map<number, number>();
    const pmd = new Map<number, number>();
    if (truck.di != null) {
      for (const r of sales.k9) {
        if (r[0] === truck.di) {
          pmn.set(r[1], r[2]);
          pmd.set(r[1], r[3]);
        }
      }
    }
    return {
      pickedTruck: truck,
      pickChart: {
        labels: computed.rm.map((m) => monthLabel(sales.months, partialSet, m)),
        datasets: [
          { label: "Net sales", data: computed.rm.map((m) => pmn.get(m) ?? 0), backgroundColor: "#2f5fd0" },
          { type: "line", label: "Invoices", yAxisID: "y1", borderColor: "#e19a1a", backgroundColor: "#e19a1a", data: computed.rm.map((m) => pmd.get(m) ?? 0) },
        ],
      },
    };
  }, [computed.filtered, computed.rm, pick, sales.k9, sales.months, partialSet]);

  const groupCols = (h: string): TableColumn<{ k: string; t: number; n: number; docs: number; act: number }>[] => [
    { header: h, left: true, value: (a) => a.k },
    numCol("Trucks", (a) => a.t),
    numCol("Net sales", (a) => a.n),
    numCol("Avg / truck", (a) => (a.act ? a.n / a.act : Number.NaN)),
    numCol("Invoices", (a) => a.docs),
    numCol("Avg invoice", (a) => (a.docs ? a.n / a.docs : Number.NaN)),
  ];

  return (
    <div>
      <div className="note">
        <b>TTD delivery trucks</b> from JSON (<i>{other.ttdFile}</i>), joined to fleet master (JSON) and ERP delivered
        sales by driver name.
      </div>
      <div className="ctl">
        <label>
          From
          <select value={fromM} onChange={(e) => { const v = Number(e.target.value); setFromM(v); if (v > toM) setToM(v); }}>
            {sales.months.map((m, i) => <option key={m} value={i}>{monthLabel(sales.months, partialSet, i)}</option>)}
          </select>
        </label>
        <label>
          To
          <select value={toM} onChange={(e) => { const v = Number(e.target.value); setToM(v); if (fromM > v) setFromM(v); }}>
            {sales.months.map((m, i) => <option key={m} value={i}>{monthLabel(sales.months, partialSet, i)}</option>)}
          </select>
        </label>
        <label>
          Delivery group
          <select value={grp} onChange={(e) => setGrp(e.target.value)}>
            <option value="">All</option>
            {computed.groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label>
          Vehicle type
          <select value={typ} onChange={(e) => setTyp(e.target.value)}>
            <option value="">All</option>
            {computed.types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Trucks", value: formatNumber(computed.filtered.length), sub: `${formatNumber(computed.activeCount)} with deliveries` },
          { label: "Net sales delivered", value: formatCompact(computed.sumN), sub: formatNumber(computed.sumN) },
          { label: "Invoices delivered", value: formatNumber(computed.sumD), sub: "OT invoices" },
          { label: "Avg per truck / month", value: formatCompact(computed.activeCount && computed.nm ? computed.sumN / computed.activeCount / computed.nm : 0), sub: "active trucks" },
          { label: "Avg invoice value", value: formatNumber(computed.sumD ? computed.sumN / computed.sumD : Number.NaN) },
          ...(other.fleetExpenses
            ? [
                {
                  label: `${other.fleetExpensesYear ?? 2026} truck expenses (DB)`,
                  value: formatCompact(computed.sumExp),
                  sub: `${formatNumber(computed.sumExp)} QAR (fuel + maint + AMC + ins)`,
                },
              ]
            : []),
          { label: "Compliance risk", value: formatNumber(computed.riskCount), sub: "registration / insurance ≤30 d or expired", tone: "neg" },
        ]}
      />

      <div className="grid">
        <div className="card">
          <h3>Net sales delivered by truck / driver</h3>
          <ChartCanvas type="bar" data={computed.topChart} tall options={TTD_TOP_OPTIONS} />
        </div>
        <div className="card">
          <h3>Monthly delivered sales &amp; invoices (selected trucks)</h3>
          <ChartCanvas type="bar" data={computed.monthlyChart} tall options={TTD_MONTHLY_OPTIONS} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>By delivery group</h3>
          <DataTable columns={groupCols("Delivery group")} rows={computed.byGroup} rowKey={(a) => a.k} searchable={false} defaultSortCol={2} />
        </div>
        <div className="card">
          <h3>By vehicle type</h3>
          <DataTable columns={groupCols("Vehicle type")} rows={computed.byType} rowKey={(a) => a.k} searchable={false} defaultSortCol={2} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Trucks &amp; drivers <span className="note">— click a row for the monthly trend</span></h3>
        <DataTable
          columns={(n) => [
            { header: "#", value: (o) => o.sn },
            { header: "Truck", left: true, value: (o) => o.no },
            { header: "Driver", left: true, value: (o) => o.drv },
            { header: "Emp. no.", value: (o) => o.emp },
            { header: "Model", left: true, value: (o) => o.model },
            { header: "Type", left: true, value: (o) => o.type },
            { header: "Delivery group", left: true, value: (o) => o.grp },
            { header: "Remark", left: true, value: (o) => o.remark },
            { header: "Year", value: (o) => o.year ?? 0, render: (o) => o.year ?? "–" },
            n("Net sales", (o) => o.n),
            n("Invoices", (o) => o.docs),
            n("Avg invoice", (o) => o.avgInv),
            n("Avg cust / mth", (o) => o.avgC, (x) => (x ? x.toFixed(0) : "–")),
            n("Avg net / mth", (o) => o.avgM),
            ...(other.fleetExpenses ? [n(`${other.fleetExpensesYear ?? 2026} exp (QAR)`, (o) => o.ytdExp)] : []),
            { header: "Registration", value: (o) => o.dReg ?? 1e9, render: (o) => <DayTag days={o.dReg} /> },
            { header: "Insurance", value: (o) => o.dIns ?? 1e9, render: (o) => <DayTag days={o.dIns} /> },
            { header: "Fleet status", left: true, value: (o) => o.status },
          ]}
          rows={computed.filtered}
          rowKey={(o) => o.no}
          searchText={(o) => `${o.no} ${o.drv} ${o.model} ${o.type} ${o.grp} ${o.user}`}
          defaultSortCol={9}
          onRowClick={(o) => setPick(o.no)}
          isSelected={(o) => pick === o.no}
        />
      </div>

      <div className="card">
        <h3>
          {pickedTruck
            ? `${pickedTruck.no} — ${pickedTruck.drv} · ${pickedTruck.model} ${pickedTruck.type} · ${pickedTruck.remark}`
            : "Select a truck"}
        </h3>
        {pickChart && <ChartCanvas type="bar" data={pickChart} height={240} options={TTD_PICK_OPTIONS} />}
      </div>
    </div>
  );
}

// ---------- 16. FLEET OVERVIEW ----------
export function FleetOverviewTab({ other }: { other: OtherData }) {
  const [status, setStatus] = useState("");
  const [div, setDiv] = useState("");
  const [typ, setTyp] = useState("");
  const [purpose, setPurpose] = useState("");

  const { fleet, opts } = useMemo(() => {
    const statusSet = new Set<string>();
    const divSet = new Set<string>();
    const typeSet = new Set<string>();
    const purposeSet = new Set<string>();
    const list = other.fleet.map((r) => {
      const dReg = daysDiffFrom(other.fleetDate, r[13]);
      const dIns = daysDiffFrom(other.fleetDate, r[14]);
      const dMun = daysDiffFrom(other.fleetDate, r[17]);
      const dTraf = daysDiffFrom(other.fleetDate, r[18]);
      const exp = other.fleetExpenses?.[r[0]];
      const stVal = r[1] || "n/a";
      const typeVal = r[4] || "n/a";
      const purposeVal = r[9] || "n/a";
      const divVal = r[10] || "n/a";
      statusSet.add(stVal);
      divSet.add(divVal);
      typeSet.add(typeVal);
      purposeSet.add(purposeVal);
      return {
        no: r[0],
        status: stVal,
        model: r[2] || "",
        cat: r[3] || "",
        type: typeVal,
        ton: r[6],
        purpose: purposeVal,
        div: divVal,
        user: r[11] || "",
        sup: r[12] || "",
        year: r[16],
        age: r[16] ? 2026 - r[16] : null,
        woqod: r[19],
        tail: r[20],
        gps: r[21],
        chiller: r[22] || "",
        amc: r[23],
        dReg,
        dIns,
        dMun,
        dTraf,
        worst: Math.min(...[dReg, dIns, dMun, dTraf].filter((x): x is number => x != null), 9999),
        ytdExp: exp?.total ?? 0,
        ytdFuel: exp?.fuel ?? 0,
        ytdMaint: exp?.maintenance ?? 0,
      };
    });
    return {
      fleet: list,
      opts: {
        statuses: [...statusSet].sort(),
        divs: [...divSet].sort(),
        types: [...typeSet].sort(),
        purposes: [...purposeSet].sort(),
      },
    };
  }, [other.fleet, other.fleetDate, other.fleetExpenses]);

  const computed = useMemo(() => {
    const f: typeof fleet = [];
    const alerts: typeof fleet = [];
    let run = 0;
    let sb = 0;
    let hold = 0;
    let oos = 0;
    let ageSum = 0;
    let ageCount = 0;
    let old = 0;
    let expReg = 0;
    let soonReg = 0;
    let expIns = 0;
    let soonIns = 0;
    let expMun = 0;
    let withMun = 0;
    let commLen = 0;
    let gps = 0;
    let sumExp = 0;
    let sumFuel = 0;
    let sumMaint = 0;

    const sm = new Map<string, number>();
    const divTotal = new Map<string, number>();
    const divStatus = new Map<string, Map<string, number>>();
    const typeMap = new Map<string, number>();
    const yearMap = new Map<number, number>();
    const makeMap = new Map<string, number>();
    const docCounts = Array.from({ length: DOC_EXPIRY_BUCKETS.length }, () => [0, 0, 0, 0]);

    for (const o of fleet) {
      if (
        (status && o.status !== status) ||
        (div && o.div !== div) ||
        (typ && o.type !== typ) ||
        (purpose && o.purpose !== purpose)
      ) {
        continue;
      }
      f.push(o);
      if (o.worst <= 60) alerts.push(o);
      if (o.status === "RUNNING") run++;
      else if (o.status === "STAND BY") sb++;
      else if (o.status === "HOLD") hold++;
      else if (o.status === "OUT OF SERVICE") oos++;

      if (o.age != null) {
        ageSum += o.age;
        ageCount++;
        if (o.age >= 10) old++;
      }
      if (o.dReg != null) {
        if (o.dReg < 0) expReg++;
        else if (o.dReg <= 30) soonReg++;
      }
      if (o.dIns != null) {
        if (o.dIns < 0) expIns++;
        else if (o.dIns <= 30) soonIns++;
      }
      if (o.dMun != null) {
        withMun++;
        if (o.dMun < 0) expMun++;
      }
      if (o.purpose === "COMMERCIAL") {
        commLen++;
        if (isYes(o.gps)) gps++;
      }
      sumExp += o.ytdExp;
      sumFuel += o.ytdFuel;
      sumMaint += o.ytdMaint;

      sm.set(o.status, (sm.get(o.status) ?? 0) + 1);
      divTotal.set(o.div, (divTotal.get(o.div) ?? 0) + 1);
      let ds = divStatus.get(o.div);
      if (!ds) {
        ds = new Map<string, number>();
        divStatus.set(o.div, ds);
      }
      ds.set(o.status, (ds.get(o.status) ?? 0) + 1);

      typeMap.set(o.type, (typeMap.get(o.type) ?? 0) + 1);
      if (o.year) yearMap.set(o.year, (yearMap.get(o.year) ?? 0) + 1);
      const mk = `${o.model} ${o.cat}`.trim();
      makeMap.set(mk, (makeMap.get(mk) ?? 0) + 1);

      const docVals = [o.dReg, o.dIns, o.dMun, o.dTraf];
      for (let di = 0; di < 4; di++) {
        const bi = DOC_EXPIRY_INDEX.get(docExpiryBucket(docVals[di]));
        if (bi !== undefined) docCounts[bi][di]++;
      }
    }

    const n = f.length;
    const avgAge = ageCount ? ageSum / ageCount : Number.NaN;
    const stc: Record<string, string> = {
      RUNNING: "#1f9d55",
      "STAND BY": "#e19a1a",
      HOLD: "#8e5bd0",
      "OUT OF SERVICE": "#d64545",
      "n/a": "#b0b8c4",
    };
    const dvs = [...divTotal.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const sts = [...sm.keys()];
    const ty = [...typeMap.entries()].sort((a, b) => b[1] - a[1]);
    const ym = [...yearMap.entries()].sort((a, b) => a[0] - b[0]);
    const docLabels = ["Registration", "Insurance", "Municipality sticker", "Traffic sticker"];
    const ct = [...makeMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);

    return {
      opts,
      f,
      alerts,
      n,
      run,
      sb,
      hold,
      oos,
      avgAge,
      old,
      expReg,
      soonReg,
      expIns,
      soonIns,
      expMun,
      withMun,
      gps,
      commLen,
      sumExp,
      sumFuel,
      sumMaint,
      cStatus: {
        labels: sts,
        datasets: [{ data: [...sm.values()], backgroundColor: sts.map((k) => stc[k] ?? "#7a8a99") }],
      },
      cDiv: {
        labels: dvs,
        datasets: sts.map((s) => ({
          label: s,
          backgroundColor: stc[s] ?? "#7a8a99",
          data: dvs.map((d) => divStatus.get(d)?.get(s) ?? 0),
        })),
      },
      cType: {
        labels: ty.map((x) => x[0]),
        datasets: [{ label: "Vehicles", data: ty.map((x) => x[1]), backgroundColor: "#2f5fd0" }],
      },
      cYear: {
        labels: ym.map((x) => String(x[0])),
        datasets: [
          {
            label: "Vehicles",
            data: ym.map((x) => x[1]),
            backgroundColor: ym.map((x) => (2026 - x[0] >= 10 ? "#d64545" : 2026 - x[0] >= 6 ? "#e19a1a" : "#1f9d55")),
          },
        ],
      },
      cDocs: {
        labels: docLabels,
        datasets: DOC_EXPIRY_BUCKETS.map((b, i) => ({
          label: b,
          backgroundColor: DOC_EXPIRY_COLORS[i],
          data: docCounts[i],
        })),
      },
      cMake: {
        labels: ct.map((x) => x[0]),
        datasets: [{ label: "Vehicles", data: ct.map((x) => x[1]), backgroundColor: "#12a594" }],
      },
    };
  }, [fleet, opts, status, div, typ, purpose]);

  const fleetCols = useMemo<TableColumn<(typeof computed.f)[number]>[]>(
    () => [
      { header: "Vehicle no.", left: true, value: (o) => o.no },
      {
        header: "Status",
        left: true,
        value: (o) => o.status,
        render: (o) => (
          <span className={`tag ${o.status === "RUNNING" ? "t-grn" : o.status === "STAND BY" ? "t-amb" : "t-red"}`}>
            {o.status}
          </span>
        ),
      },
      { header: "Model", left: true, value: (o) => `${o.model} ${o.cat}`.trim() },
      { header: "Type", left: true, value: (o) => o.type },
      { header: "Year", value: (o) => o.year ?? 0, render: (o) => o.year ?? "–" },
      { header: "Division", left: true, value: (o) => o.div },
      { header: "Current user", left: true, value: (o) => o.user },
      { header: "Supervision", left: true, value: (o) => o.sup },
      { header: "Registration", value: (o) => o.dReg ?? 1e9, render: (o) => <DayTag days={o.dReg} /> },
      { header: "Insurance", value: (o) => o.dIns ?? 1e9, render: (o) => <DayTag days={o.dIns} /> },
      { header: "Municipality", value: (o) => o.dMun ?? 1e9, render: (o) => <DayTag days={o.dMun} /> },
      { header: "Traffic", value: (o) => o.dTraf ?? 1e9, render: (o) => <DayTag days={o.dTraf} /> },
      { header: "GPS", left: true, value: (o) => o.gps ?? "", render: (o) => (isYes(o.gps) ? "✓" : "–") },
      { header: "Woqod", left: true, value: (o) => o.woqod ?? "", render: (o) => (isYes(o.woqod) ? "✓" : "–") },
      { header: "Tail lift", left: true, value: (o) => o.tail ?? "", render: (o) => (isYes(o.tail) ? "✓" : "–") },
      { header: "Chiller brand", left: true, value: (o) => o.chiller },
      { header: "AMC", left: true, value: (o) => o.amc ?? "", render: (o) => (isYes(o.amc) ? "✓" : "–") },
      ...(other.fleetExpenses
        ? [
            numCol<(typeof computed.f)[number]>(`${other.fleetExpensesYear ?? 2026} Fuel`, (o) => o.ytdFuel),
            numCol<(typeof computed.f)[number]>(`${other.fleetExpensesYear ?? 2026} Maint.`, (o) => o.ytdMaint),
            numCol<(typeof computed.f)[number]>(`${other.fleetExpensesYear ?? 2026} Total Exp.`, (o) => o.ytdExp),
          ]
        : []),
    ],
    [other.fleetExpenses, other.fleetExpensesYear],
  );

  return (
    <div>
      <div className="note">
        <b>Fleet master</b> from JSON (<i>{other.fleetFile}</i>) — position as of <b>{formatDmy(other.fleetDate)}</b>.
      </div>
      <div className="ctl">
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {computed.opts.statuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label>
          Division
          <select value={div} onChange={(e) => setDiv(e.target.value)}>
            <option value="">All</option>
            {computed.opts.divs.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label>
          Vehicle type
          <select value={typ} onChange={(e) => setTyp(e.target.value)}>
            <option value="">All</option>
            {computed.opts.types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label>
          Purpose
          <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            <option value="">All</option>
            {computed.opts.purposes.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      </div>

      <KpiGrid
        items={[
          { label: "Vehicles", value: formatNumber(computed.n), sub: `${formatNumber(fleet.length)} in master` },
          { label: "Running", value: formatNumber(computed.run), sub: `${formatPercent(computed.n ? computed.run / computed.n : Number.NaN)} of selection` },
          { label: "Stand-by / Hold / Out of service", value: formatNumber(computed.sb + computed.hold + computed.oos), sub: `${computed.sb} stand-by · ${computed.hold} hold · ${computed.oos} OOS`, tone: computed.sb + computed.hold + computed.oos ? "warn" : "" },
          { label: "Average age", value: Number.isFinite(computed.avgAge) ? `${computed.avgAge.toFixed(1)} yrs` : "–", sub: `${computed.old} vehicles ≥10 yrs` },
          { label: "Registration expired / ≤30 d", value: `${computed.expReg} / ${computed.soonReg}`, tone: "neg" },
          { label: "Insurance expired / ≤30 d", value: `${computed.expIns} / ${computed.soonIns}`, tone: "neg" },
          { label: "Municipality sticker expired", value: formatNumber(computed.expMun), sub: `${formatNumber(computed.withMun)} with a date`, tone: "neg" },
          { label: "GPS on commercial", value: formatPercent(computed.commLen ? computed.gps / computed.commLen : Number.NaN), sub: `${computed.gps} of ${computed.commLen}` },
          ...(other.fleetExpenses
            ? [
                {
                  label: `${other.fleetExpensesYear ?? 2026} fleet expenses (DB)`,
                  value: formatCompact(computed.sumExp),
                  sub: `Fuel ${formatCompact(computed.sumFuel)} · Maint ${formatCompact(computed.sumMaint)}`,
                },
              ]
            : []),
        ]}
      />

      <div className="grid">
        <div className="card">
          <h3>Status mix</h3>
          <ChartCanvas type="doughnut" data={computed.cStatus} options={FLEET_STATUS_OPTIONS} />
        </div>
        <div className="card">
          <h3>Vehicles by division (by status)</h3>
          <ChartCanvas type="bar" data={computed.cDiv} options={FLEET_DIV_OPTIONS} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>Vehicles by type</h3>
          <ChartCanvas type="bar" data={computed.cType} options={FLEET_NO_LEGEND_NO_X_GRID} />
        </div>
        <div className="card">
          <h3>Vehicles by model year (age profile)</h3>
          <ChartCanvas type="bar" data={computed.cYear} options={FLEET_NO_LEGEND_NO_X_GRID} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h3>Document expiry — days from {formatDmy(other.fleetDate)}</h3>
          <ChartCanvas type="bar" data={computed.cDocs} options={FLEET_DOCS_OPTIONS} />
        </div>
        <div className="card">
          <h3>Make / category (top 12)</h3>
          <ChartCanvas type="bar" data={computed.cMake} options={FLEET_MAKE_OPTIONS} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Compliance alerts <span className="note">— vehicles with any document expired or due within 60 days</span></h3>
        <DataTable
          columns={fleetCols}
          rows={computed.alerts}
          rowKey={(o) => o.no}
          searchText={(o) => `${o.no} ${o.model} ${o.cat} ${o.type} ${o.div} ${o.user} ${o.sup}`}
          defaultSortCol={8}
          defaultSortDir={1}
          limit={300}
          footer="Sorted by registration days; negative = expired."
        />
      </div>

      <div className="card">
        <h3>Vehicle list</h3>
        <DataTable
          columns={fleetCols}
          rows={computed.f}
          rowKey={(o) => o.no}
          searchText={(o) => `${o.no} ${o.model} ${o.cat} ${o.type} ${o.div} ${o.user} ${o.sup}`}
          defaultSortCol={0}
          defaultSortDir={1}
          limit={300}
        />
      </div>
    </div>
  );
}
