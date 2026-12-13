import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/guard";
import { loadV2SupplierPayablesData } from "@/lib/v2-trading-data";
import { StandaloneSupplierPayables } from "./_components/StandaloneSupplierPayables";

export const metadata = { title: "Supplier Payables Dashboard · One Transind" };

export default function Page() {
  return <Suspense fallback={null}><Content /></Suspense>;
}

async function Content() {
  await connection();
  await requireUser("trading");
  const payables = await loadV2SupplierPayablesData();
  return <StandaloneSupplierPayables payables={payables} />;
}
