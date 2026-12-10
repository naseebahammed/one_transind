import { apiGuard, requireUser } from "@/lib/guard";
import { canOpen, type UserModules } from "@/lib/modules";
import { askAnalyst, hasAnthropicKey } from "@/lib/ask-ai";
import { cleanMultilineText } from "@/lib/input-validation";
import { connection } from "next/server";
import { getOverview, getOverviewBrands, getCustomers } from "@/lib/data";
import { alManzilKey, dailyYears, occupancy, report, revenueLines, years, loadReports } from "@/lib/reports";
import { sum } from "@/lib/format";

const MAX_Q = 1000;

/** The assistant only sees data from modules the person may open: sales figures need Sales, Trading, or the dashboard, customers need Customers, real estate needs Real Estate. */
const allowedParts = (modules: UserModules) => ({
  sales: canOpen(modules, "sales") || canOpen(modules, "dashboard") || canOpen(modules, "trading"),
  customers: canOpen(modules, "customers"),
  realEstate: canOpen(modules, "real-estate"),
});

async function context(allowed: ReturnType<typeof allowedParts>) {
  const [reports, o, brands, c] = await Promise.all([
    allowed.realEstate ? loadReports() : null,
    allowed.sales ? getOverview() : null,
    allowed.sales ? getOverviewBrands() : null,
    allowed.customers ? getCustomers() : null,
  ]);
  const alManzil = reports ? alManzilKey(reports) : "", ys = reports ? years(reports, alManzil) : [], cur = ys.at(-1), stayYear = reports ? dailyYears(reports, alManzil).at(-1) : undefined;
  const occ = reports && stayYear ? occupancy(reports, stayYear, alManzil) : [];
  const avail = sum(occ.map((m) => m.avail)) || 1, sold = sum(occ.map((m) => m.sold)) || 1;
  return JSON.stringify({
    ...(o && brands ? {
      year: o.year,
      latestMonth: o.month + 1,
      latestMonthCoversDays: o.day, // the latest month is partial: brands, customers and last-month figures use the same days of the month before
      monthly: o.months.map(({ month, value, cost }) => ({ month, sales: Math.round(value), cost: Math.round(cost) })),
      brands: brands.map(({ name, value, lastMonth }) => ({ brand: name, thisMonth: Math.round(value), lastMonth: Math.round(lastMonth) })),
    } : {}),
    ...(c ? { topCustomers: c.customers.slice(0, 20).map((x) => ({ name: x.name, group: x.group, ytd: Math.round(x.ytd), thisMonth: Math.round(x.mtd), lastMonth: Math.round(x.lastMonth) })) } : {}),
    ...(reports ? { realEstate: {
      source: "Al Manzil (Transind Real Estate)",
      byYear: ys.map((y) => { const r = report(reports, y, alManzil); return { year: y, revenue: Math.round(sum(r.revenue)), totalCost: Math.round(sum(r.totalCost)), net: Math.round(sum(r.net)) }; }),
      latestYear: cur,
      occupancyPct: Math.round(sum(occ.map((m) => m.sold)) / avail * 1000) / 10,
      averageDailyRate: stayYear ? Math.round(sum(occ.map((m) => m.room)) / sold) : 0,
      revenueBySource: cur ? revenueLines(reports, cur, alManzil).map(([line, value]) => ({ line, value: Math.round(value) })) : [],
    } } : {}),
  });
}

export async function POST(req: Request) {
  return apiGuard(req, "user", "ask", async () => {
    await connection();
    const { modules } = await requireUser();
    const allowed = allowedParts(modules);
    if (!allowed.sales && !allowed.customers && !allowed.realEstate) {
      return Response.json({ error: "Ask AI has no data you are allowed to see. Ask an administrator for access to a module." }, { status: 403 });
    }
    if (!hasAnthropicKey()) return Response.json({ error: "Ask AI is not configured." }, { status: 503 });

    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, "utf8") > 8_192) {
      return Response.json({ error: "Request payload is too large." }, { status: 413 });
    }
    let parsedBody: { question?: unknown } = {};
    try {
      parsedBody = JSON.parse(rawBody) as { question?: unknown };
    } catch {
      parsedBody = {};
    }
    const { question: rawQuestion } = parsedBody;
    if (typeof rawQuestion !== "string" || rawQuestion.length > MAX_Q) {
      return Response.json({ error: `Ask a question of 1-${MAX_Q} characters` }, { status: 400 });
    }
    const question = cleanMultilineText(rawQuestion, MAX_Q);
    if (!question) {
      return Response.json({ error: `Ask a question of 1-${MAX_Q} characters` }, { status: 400 });
    }

    const data = await context(allowed); // before the timeout starts, so slow queries do not eat Claude's 20 s
    const reply = await askAnalyst(data, question);
    if ("error" in reply) return Response.json({ error: reply.error }, { status: reply.status });
    return Response.json({ answer: reply.answer });
  });
}
