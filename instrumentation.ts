// Runs once when the server starts. The mail timer is off unless MAIL_AUTO_IMPORT=true, so a dev server on the live database never loads mail by surprise.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.MAIL_AUTO_IMPORT !== "true") return;
  const { startMailTimer } = await import("@/lib/mail-timer");
  startMailTimer();
}
