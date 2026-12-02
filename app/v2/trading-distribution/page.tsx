import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/guard";
import { TradingDistribution } from "./_components/TradingDistribution";

export const metadata = { title: "Trading & Distribution Dashboard · One Transind" };

export default function Page() {
  return <Suspense fallback={null}><Content /></Suspense>;
}

async function Content() {
  await connection();
  await requireUser("trading");
  return <TradingDistribution />;
}
