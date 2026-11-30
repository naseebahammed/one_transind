// Runs once when the server starts. The cache lives in memory, so a restart or deploy empties it; this fills the heavy sales queries
// before the first person opens /dashboard. Production only: a dev start must not hit the live database with 13 big queries.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { warmSalesCache } = await import("@/lib/warm-sales-cache");
  // Not awaited: the server starts at once and the warm-up runs in the background. A failure only means the first visitor waits, as before.
  warmSalesCache()
    .then(({ ok, failed, durationMs }) => console.log(`Startup cache warm-up: ${ok} ok, ${failed} failed, ${(durationMs / 1000).toFixed(1)}s`))
    .catch((error) => console.error("Startup cache warm-up failed:", error));
}
