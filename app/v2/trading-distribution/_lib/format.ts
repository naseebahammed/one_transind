export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export const PALETTE = [
  "#2f5fd0",
  "#12a594",
  "#e19a1a",
  "#d64545",
  "#8e5bd0",
  "#3a9ad9",
  "#7a8a99",
  "#c2569b",
  "#5aa02c",
  "#b5651d",
] as const;

const YEAR_COLORS: Record<number, string> = {
  2024: "#7a8a99",
  2025: "#2f5fd0",
  2026: "#12a594",
};

export function yearColor(year: number): string {
  return YEAR_COLORS[year] ?? PALETTE[year % PALETTE.length];
}

export const OP_LABELS: Record<string, string> = {
  DTS: "DTS – Van sales",
  OT: "OT – Modern trade",
};

export const CHANNEL_LABELS: Record<string, string> = {
  MT: "MT – Modern trade",
  GT: "GT – General trade",
  WS: "WS – Wholesale",
  PS: "PS – Petrol station",
};

export function formatNumber(x: number | null | undefined): string {
  return x != null && Number.isFinite(x) ? Math.round(x).toLocaleString("en-US") : "–";
}

export function formatCompact(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return "–";
  const abs = Math.abs(x);
  if (abs >= 1e6) return (x / 1e6).toFixed(2) + "M";
  if (abs >= 1e3) return (x / 1e3).toFixed(0) + "K";
  return String(Math.round(x));
}

export function formatPercent(x: number | null | undefined): string {
  return x != null && Number.isFinite(x) ? (x * 100).toFixed(1) + "%" : "–";
}

export function formatDmy(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return "";
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
}

export function monthLabel(months: string[], partialSet: Set<number>, idx: number): string {
  const m = months[idx];
  if (!m) return "";
  return `${MONTH_NAMES[Number(m.slice(5)) - 1]}-${m.slice(2, 4)}${partialSet.has(idx) ? "*" : ""}`;
}

export function yearOfMonth(months: string[], idx: number): number {
  return Number(months[idx]?.slice(0, 4) ?? 0);
}

export function monthIndexOfMonth(months: string[], idx: number): number {
  return Number(months[idx]?.slice(5) ?? 1) - 1;
}

export interface SalesAgg {
  n: number;
  r: number;
  c: number;
  q: number;
  rq: number;
  nr: number;
  cy: number;
  py: number;
  mths: number;
}

export function zeroAgg(): SalesAgg {
  return { n: 0, r: 0, c: 0, q: 0, rq: 0, nr: 0, cy: 0, py: 0, mths: 0 };
}

export function addAgg(a: SalesAgg, row: number[], offset: number): void {
  a.n += row[offset];
  a.r += row[offset + 1];
  a.c += row[offset + 2];
  a.q += row[offset + 3];
  a.rq += row[offset + 4];
}

export function returnValue(a: SalesAgg): number {
  return -a.r;
}

export function returnPct(a: SalesAgg): number {
  return a.nr - a.r > 0 ? -a.r / (a.nr - a.r) : Number.NaN;
}

export function grossMarginPct(a: SalesAgg): number {
  return a.n > 0 ? (a.n - a.c) / a.n : Number.NaN;
}

export function sumAggMap(map: Map<number, SalesAgg>): SalesAgg {
  const total = zeroAgg();
  for (const a of map.values()) {
    total.n += a.n;
    total.nr += a.nr;
    total.r += a.r;
    total.c += a.c;
    total.q += a.q;
    total.rq += a.rq;
    total.cy += a.cy;
    total.py += a.py;
  }
  return total;
}

export const EXPIRY_BUCKETS = [
  [0, 30, "0-30 days"],
  [31, 60, "31-60 days"],
  [61, 90, "61-90 days"],
  [91, 120, "91-120 days"],
  [121, 1e9, ">120 days"],
] as const;

export function expiryBucketOf(days: number): string {
  if (days < 0) return "Expired";
  const found = EXPIRY_BUCKETS.find((b) => days >= b[0] && days <= b[1]);
  return found ? found[2] : "n/a";
}

export const AR_BUCKETS = ["Not due", "1-30", "31-60", "61-90", "91-120", "121-150", "151-180", ">180"] as const;
export const AR_COLORS = ["#1f9d55", "#8bc34a", "#e1c11a", "#e19a1a", "#d6743a", "#d64545", "#a33", "#611"] as const;

export function arBucketIndex(days: number): number {
  if (days <= 0) return 0;
  if (days <= 30) return 1;
  if (days <= 60) return 2;
  if (days <= 90) return 3;
  if (days <= 120) return 4;
  if (days <= 150) return 5;
  if (days <= 180) return 6;
  return 7;
}

export const COVER_STATUSES = ["0-30 d", "31-60 d", "61-90 d", "91-180 d", ">180 d", "No recent sales", "Zero/negative"] as const;

export function coverStatusOf(qty: number, rate: number, cover: number): string {
  if (qty <= 0) return "Zero/negative";
  if (rate <= 0) return "No recent sales";
  if (cover <= 30) return "0-30 d";
  if (cover <= 60) return "31-60 d";
  if (cover <= 90) return "61-90 d";
  if (cover <= 180) return "91-180 d";
  return ">180 d";
}

export const DOC_EXPIRY_BUCKETS = ["Expired", "0-30 d", "31-60 d", "61-90 d", ">90 d", "No date"] as const;
export const DOC_EXPIRY_COLORS = ["#d64545", "#e19a1a", "#e1c11a", "#8bc34a", "#1f9d55", "#b0b8c4"] as const;

export function docExpiryBucket(days: number | null): string {
  if (days == null) return "No date";
  if (days < 0) return "Expired";
  if (days <= 30) return "0-30 d";
  if (days <= 60) return "31-60 d";
  if (days <= 90) return "61-90 d";
  return ">90 d";
}

export function accountLabel(code: string): string {
  if (code === "6108") return "6108 FOC support";
  if (code === "6105") return "6105 Credit notes";
  return `Acct ${code}`;
}
