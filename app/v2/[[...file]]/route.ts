import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { requireUser } from "@/lib/guard";

// The v2 dashboards are plain HTML + JSON kept in data/v2 (never in public/), served here only to signed-in users with the trading module. data/sales.json is rebuilt from the database by scripts/build-v2-sales.mjs.
const ROOT = join(process.cwd(), "data", "v2");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".js": "text/javascript; charset=utf-8" };

export async function GET(_req: Request, { params }: { params: Promise<{ file?: string[] }> }) {
  await requireUser("trading");
  const parts = (await params).file;
  if (!parts) return new Response(null, { status: 307, headers: { Location: "/v2/trading-distribution.html" } });
  const path = normalize(join(ROOT, ...parts));
  const type = TYPES[extname(path)];
  if (!type || !path.startsWith(ROOT + sep)) return new Response(null, { status: 404 });
  try {
    return new Response(new Uint8Array(await readFile(path)), {
      headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300", Vary: "Cookie" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
