import { Suspense } from "react";
import { connection } from "next/server";
import { loadTradingMonths } from "@/lib/trading-pnl";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { requireUser } from "@/lib/guard";
import { TradingDashboard } from "@/components/TradingDashboard";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata = { title: "Transind Trading Sales Dashboard 2026 · One Transind" };

export default function Page() {
  return <Suspense fallback={<PageSkeleton kpis={4} panels={2} />}><Content /></Suspense>;
}

async function Content() {
  await connection();
  await requireUser("finance");
  return <TradingDashboard months={await loadTradingMonths(currentCalendarPeriod().year)} />;
}
