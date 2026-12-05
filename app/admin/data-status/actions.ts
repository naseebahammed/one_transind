"use server";

import { revalidatePath, updateTag } from "next/cache";
import { addLog } from "@/lib/db";
import { requireAdmin } from "@/lib/guard";
import { REPORTS_CACHE_TAG } from "@/lib/reports";
import { SALES_CACHE_TAG, SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";
import { warmSalesCache } from "@/lib/warm-sales-cache";

export async function refreshAndWarmSalesCache() {
  await requireAdmin("mutation");
  updateTag(SALES_CACHE_TAG);
  updateTag(SALES_ERP_CACHE_TAG);
  updateTag(REPORTS_CACHE_TAG);
  const { ok, failed, durationMs } = await warmSalesCache();
  await addLog(`Warmed sales & report caches (${ok} ok${failed ? `, ${failed} failed` : ""}, ${(durationMs / 1000).toFixed(1)}s)`, failed === 0, ok);
  for (const p of ["/dashboard", "/sales", "/trading", "/customers", "/logistics", "/admin", "/admin/data-status", "/admin/activity"]) {
    revalidatePath(p);
  }
}
