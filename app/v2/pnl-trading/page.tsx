import { Suspense } from "react";
import { requireUser } from "@/lib/guard";
import { TradingDashboard } from "@/components/TradingDashboard";
import { PageSkeleton } from "@/components/PageSkeleton";
import { V2Shell } from "../_components/V2Shell";

export const metadata = { title: "Transind Trading Sales Dashboard 2026 · One Transind" };

export default function Page() {
  return (
    <V2Shell title="Trading & Distribution Dashboard" active="/v2/pnl-trading">
      <Suspense fallback={<PageSkeleton kpis={4} panels={2} />}><Content /></Suspense>
    </V2Shell>
  );
}

async function Content() {
  await requireUser("finance");
  return <TradingDashboard pnlHref="/v2/pnl" />;
}
