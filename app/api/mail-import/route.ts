import { apiGuard } from "@/lib/guard";
import { runMailImport } from "@/lib/mail-import";
import { hasMailImportToken } from "@/lib/mail-token";
import { connection } from "next/server";

// GET shows what the mail import would load and writes nothing. POST loads it. Admin only.
// The "importDownload" bucket is borrowed for its limits (30 a minute, 2 at once), which suit a manual trigger.
// The server's own timer (lib/mail-timer.ts) also POSTs here with MAIL_IMPORT_TOKEN; proxy.ts lets that one request through without a session.
let timerRunning = false;

export async function GET(req: Request) {
  return apiGuard(req, "admin", "importDownload", async () => {
    await connection();
    return Response.json(await runMailImport(false), { headers: { "Cache-Control": "private, no-store" } });
  });
}

export async function POST(req: Request) {
  if (hasMailImportToken(req.headers)) {
    if (timerRunning) return Response.json({ error: "A mail import is already running." }, { status: 429 });
    timerRunning = true;
    try {
      await connection();
      return Response.json(await runMailImport(true), { headers: { "Cache-Control": "private, no-store" } });
    } finally {
      timerRunning = false;
    }
  }
  return apiGuard(req, "admin", "importDownload", async () => {
    await connection();
    return Response.json(await runMailImport(true), { headers: { "Cache-Control": "private, no-store" } });
  });
}
