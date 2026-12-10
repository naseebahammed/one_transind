import { headers } from "next/headers";
import { q } from "@/lib/db";
import { extractClientIp } from "@/lib/rate-limit";

export type LoginRow = { email: string; ip: string | null; at: string };

/** Writes one sign-in to app.login_log. Never throws: a logging problem must not lock anyone out. */
export async function recordLogin(email: string | undefined): Promise<void> {
  if (!email) return;
  try {
    await q("INSERT INTO app.login_log(email, ip) VALUES($1, $2)", [email, extractClientIp(await headers())]);
  } catch (error) {
    console.error("login log failed", error);
  }
}

export const listRecentLogins = (limit = 50) =>
  q<LoginRow>("SELECT email, ip, at::text AS at FROM app.login_log ORDER BY at DESC LIMIT $1", [limit]);
