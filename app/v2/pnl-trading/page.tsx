import { Suspense } from "react";
import { connection } from "next/server";
import { loadTradingMonths } from "@/lib/trading-pnl";
import { currentCalendarPeriod } from "@/lib/period-calc";
import { requireUser } from "@/lib/guard";
import { V2Shell } from "../_components/V2Shell";
import { V2TradingPnl } from "./_components/V2TradingPnl";
import { V2TradingPnlSkeleton } from "./_components/V2TradingPnlSkeleton";

export const metadata = { title: "Trading P&L · One Transind" };

export default function Page() {
  return (
    <V2Shell title="Trading & Distribution Dashboard">
      <Suspense fallback={<V2TradingPnlSkeleton />}>
        <Content />
      </Suspense>
    </V2Shell>
  );
}

async function Content() {
  await connection();
  await requireUser("finance");
  const year = currentCalendarPeriod().year;
  const months = await loadTradingMonths(year);
  return <V2TradingPnl months={months} year={year} />;
}
