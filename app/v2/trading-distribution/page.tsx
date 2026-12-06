import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/guard";
import { TradingDistribution } from "./_components/TradingDistribution";

export const metadata = { title: "Trading & Distribution Dashboard · One Transind" };

function DashboardFallback() {
  return (
    <div aria-busy="true" style={{ padding: "18px 24px", color: "#6b7686", fontSize: 14 }}>
      Loading Trading &amp; Distribution Dashboard…
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<DashboardFallback />}><Content /></Suspense>;
}

async function Content() {
  await connection();
  await requireUser("trading");
  return (
    <>
      <link rel="preload" href="/v2/data/sales-core.json" as="fetch" crossOrigin="use-credentials" />
      <link rel="preload" href="/v2/data/fin.json" as="fetch" crossOrigin="use-credentials" />
      <TradingDistribution />
    </>
  );
}
