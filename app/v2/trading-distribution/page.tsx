import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/guard";
import { DashboardPageSkeleton } from "./_components/DashboardSkeleton";
import { TradingDistribution } from "./_components/TradingDistribution";

export const metadata = { title: "Trading & Distribution Dashboard · One Transind" };

export default function Page() {
  return <Suspense fallback={<DashboardPageSkeleton />}><Content /></Suspense>;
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
