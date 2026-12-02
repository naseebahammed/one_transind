import { requireUser } from "@/lib/guard";
import {
  loadV2FinData,
  loadV2OtherData,
  loadV2SalesData,
  loadV2SupplierPayablesData,
} from "@/lib/v2-trading-data";

// JSON behind the v2 dashboards, kept in data/v2/data (never in public/) and served only to signed-in users with the trading module.
// Every endpoint merges live PostgreSQL tables with bundled JSON fallbacks for datasets not yet in the database.
const FILES = new Set(["sales.json", "other.json", "fin.json", "supplier-payables.json"]);

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "private, max-age=300",
  Vary: "Cookie",
} as const;

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  await requireUser("trading");
  const { file } = await params;
  if (!FILES.has(file)) return new Response(null, { status: 404 });

  try {
    if (file === "sales.json") {
      const data = await loadV2SalesData();
      return Response.json(data, { headers: JSON_HEADERS });
    }
    if (file === "other.json") {
      const data = await loadV2OtherData();
      return Response.json(data, { headers: JSON_HEADERS });
    }
    if (file === "fin.json") {
      const data = await loadV2FinData();
      return Response.json(data, { headers: JSON_HEADERS });
    }
    if (file === "supplier-payables.json") {
      const data = await loadV2SupplierPayablesData();
      return Response.json(data, { headers: JSON_HEADERS });
    }
    return new Response(null, { status: 404 });
  } catch {
    return new Response(null, { status: 404 });
  }
}
