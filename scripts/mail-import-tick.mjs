// Asks the app to load new mail every 5 minutes. Runs as its own container (see docker-compose.yml).
// The call has to come from outside the app: its data layer only works inside a web request, so an in-app timer fails.
const url = process.env.MAIL_IMPORT_URL ?? "http://app:3000/api/mail-import";
const token = process.env.MAIL_IMPORT_TOKEN;
const EVERY_MS = 5 * 60_000;

if (!token || token.length < 32) {
  console.error("MAIL_IMPORT_TOKEN (32 or more characters) is not set.");
  process.exit(1);
}

async function tick() {
  try {
    const response = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "user-agent": "one-transind-mail-tick" }, signal: AbortSignal.timeout(10 * 60_000) });
    if (!response.ok) return console.error(`${new Date().toISOString()} error ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const lines = await response.json();
    const changed = lines.filter((line) => ["loaded", "failed", "marked read"].includes(line.status));
    for (const line of changed) console.log(`${new Date().toISOString()} ${line.status}: ${line.file} ${line.note}`);
    console.log(`${new Date().toISOString()} checked: ${changed.length} changed`);
  } catch (error) {
    console.error(`${new Date().toISOString()} error: ${error.message}${error.cause ? ` (${error.cause.code ?? error.cause.message})` : ""}`);
  }
}

await new Promise((resolve) => setTimeout(resolve, 30_000)); // the app container may still be starting
for (;;) {
  await tick();
  await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
}
