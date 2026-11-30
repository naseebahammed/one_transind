import { revalidateTag } from "next/cache";
import { connection } from "next/server";
import { apiGuard } from "@/lib/guard";
import { hasMailImportToken } from "@/lib/mail-token";
import { SALES_CACHE_TAG, SALES_ERP_CACHE_TAG } from "@/lib/sales-targets";
import { warmSalesCache } from "@/lib/warm-sales-cache";

// POST clears the cached sales queries and fills them again. scripts/refresh-sales.mjs calls it after the ERP copy is refreshed.
// It proves itself with the same server-only token as the mail timer (MAIL_IMPORT_TOKEN); proxy.ts lets that one request through without a session. Admins can call it too.
let warming = false;

async function warm() {
  if (warming) return Response.json({ error: "A warm-up is already running." }, { status: 429 });
  warming = true;
  try {
    await connection();
    for (const tag of [SALES_CACHE_TAG, SALES_ERP_CACHE_TAG]) revalidateTag(tag, { expire: 0 });
    return Response.json(await warmSalesCache(), { headers: { "Cache-Control": "private, no-store" } });
  } finally {
    warming = false;
  }
}

export async function POST(req: Request) {
  if (hasMailImportToken(req.headers)) return warm();
  return apiGuard(req, "admin", "importDownload", warm);
}
