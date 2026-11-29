import { apiGuard } from "@/lib/guard";
import { runMailImport } from "@/lib/mail-import";
import { connection } from "next/server";

// GET shows what the mail import would load and writes nothing. POST loads it. Admin only.
// The "importDownload" bucket is borrowed for its limits (30 a minute, 2 at once), which suit a manual trigger.
export async function GET(req: Request) {
  return apiGuard(req, "admin", "importDownload", async () => {
    await connection();
    return Response.json(await runMailImport(false), { headers: { "Cache-Control": "private, no-store" } });
  });
}

export async function POST(req: Request) {
  return apiGuard(req, "admin", "importDownload", async () => {
    await connection();
    return Response.json(await runMailImport(true), { headers: { "Cache-Control": "private, no-store" } });
  });
}
