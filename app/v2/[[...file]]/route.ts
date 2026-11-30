import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { requireUser } from "@/lib/guard";
import { loadTradingSalesJson } from "@/lib/trading-sales-cube";

// The v2 dashboards are plain HTML + JSON kept in data/v2 (never in public/), served here only to signed-in users with the trading module.
const ROOT = join(process.cwd(), "data", "v2");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".js": "text/javascript; charset=utf-8" };

export async function GET(req: Request, { params }: { params: Promise<{ file?: string[] }> }) {
  await requireUser("trading");
  const parts = (await params).file;
  if (!parts) return Response.redirect(new URL("/v2/trading-distribution.html", req.url), 307);
  if (parts.join("/") === "data/sales.json") {
    // Sales come live from the database; if that fails the last saved file is served instead and the header says so.
    try {
      return new Response(await loadTradingSalesJson(), { headers: { "Content-Type": TYPES[".json"], "X-Data-Source": "database", "Cache-Control": "private, max-age=300", Vary: "Cookie" } });
    } catch (error) {
      console.error("v2 live sales failed, serving the saved file:", error);
    }
  }
  const path = normalize(join(ROOT, ...parts));
  const type = TYPES[extname(path)];
  if (!type || !path.startsWith(ROOT + sep)) return new Response(null, { status: 404 });
  try {
    return new Response(new Uint8Array(await readFile(path)), {
      headers: { "Content-Type": type, "X-Data-Source": "file", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300", Vary: "Cookie" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
