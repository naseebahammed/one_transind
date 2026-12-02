import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { requireUser } from "@/lib/guard";

// JSON behind the v2 dashboards, kept in data/v2/data (never in public/) and served only to signed-in users with the trading module.
// sales.json is rebuilt from the database by scripts/build-v2-sales.mjs. With V2_SALES_DIR set (docker-compose.yml), the refresh container writes the newest one into a folder shared with this app; the bundled copy is the fallback.
const FILES = new Set(["sales.json", "other.json", "fin.json", "supplier-payables.json"]);
const BUNDLED = join(process.cwd(), "data", "v2", "data");

async function read(file: string) {
  if (file === "sales.json" && process.env.V2_SALES_DIR) {
    try { return await readFile(join(process.env.V2_SALES_DIR, file)); } catch { /* not built yet: serve the bundled copy */ }
  }
  return readFile(join(BUNDLED, file));
}

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  await requireUser("trading");
  const { file } = await params;
  if (!FILES.has(file)) return new Response(null, { status: 404 });
  try {
    return new Response(new Uint8Array(await read(file)), {
      headers: { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300", Vary: "Cookie" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
