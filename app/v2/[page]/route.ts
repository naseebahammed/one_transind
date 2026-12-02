// The v2 dashboards used to be HTML files. Old links and bookmarks to them move to the Next.js pages.
const MOVED: Record<string, string> = {
  "index.html": "/v2",
  "trading-distribution.html": "/v2/trading-distribution",
  "supplier-payables.html": "/v2/supplier-payables",
};

export async function GET(_req: Request, { params }: { params: Promise<{ page: string }> }) {
  const target = MOVED[(await params).page];
  return target ? new Response(null, { status: 308, headers: { Location: target } }) : new Response(null, { status: 404 });
}
