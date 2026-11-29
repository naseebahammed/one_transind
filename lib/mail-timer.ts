import { runMailImport } from "@/lib/mail-import";

const EVERY_MINUTES = 5;
const globalState = globalThis as { mailTimerStarted?: boolean };

/** Checks the reports mailbox every few minutes for as long as the server runs. shortcut: one server process only; with several, each would run the check (the app.mail_imports row keeps a file from loading twice, but they could race). */
export function startMailTimer() {
  if (globalState.mailTimerStarted) return; // dev hot reload calls register again
  globalState.mailTimerStarted = true;
  let running = false;
  const check = async () => {
    if (running) return;
    running = true;
    try {
      const lines = await runMailImport(true);
      const changed = lines.filter((l) => l.status === "loaded" || l.status === "failed" || l.status === "marked read");
      if (changed.length) console.log(`[mail import] ${changed.map((l) => `${l.status}: ${l.file}${l.note && l.status === "failed" ? ` (${l.note})` : ""}`).join("; ")}`);
    } catch (error) {
      console.error(`[mail import] ${(error as Error).message}`);
    } finally {
      running = false;
    }
  };
  setTimeout(check, 60_000);
  setInterval(check, EVERY_MINUTES * 60_000);
}
