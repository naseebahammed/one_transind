import { createHash, timingSafeEqual } from "node:crypto";

const MIN_LENGTH = 32;
const digest = (text: string) => createHash("sha256").update(text).digest();

/** True when the request carries the server's own MAIL_IMPORT_TOKEN as a bearer token. A missing or short token in the environment switches the feature off. */
export function hasMailImportToken(headers: Pick<Headers, "get">, token = process.env.MAIL_IMPORT_TOKEN): boolean {
  if (!token || token.length < MIN_LENGTH) return false;
  const sent = /^Bearer (.+)$/.exec(headers.get("authorization") ?? "")?.[1];
  return sent !== undefined && timingSafeEqual(digest(sent), digest(token));
}
