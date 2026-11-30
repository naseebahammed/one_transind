// Read-only access to the reports mailbox through Microsoft Graph (application permission Mail.Read).
// Credentials come from MAIL_TENANT_ID, MAIL_CLIENT_ID, MAIL_CLIENT_SECRET and MAIL_MAILBOX in .env.local.

export type MailAttachment = {
  messageId: string;
  attachmentId: string;
  name: string;
  size: number;
  sender: string;
  subject: string;
  received: string;
  isRead: boolean;
};

const GRAPH = "https://graph.microsoft.com/v1.0";

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env.local.`);
  return value;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function graphToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const response = await fetch(`https://login.microsoftonline.com/${setting("MAIL_TENANT_ID")}/oauth2/v2.0/token`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: setting("MAIL_CLIENT_ID"),
      client_secret: setting("MAIL_CLIENT_SECRET"),
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });
  const body = (await response.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!body.access_token) throw new Error(`Mail sign-in failed: ${body.error ?? response.status}.`);
  const ttlMs = Math.max(60, (body.expires_in ?? 3600) - 60) * 1000;
  cachedToken = { value: body.access_token, expiresAt: Date.now() + ttlMs };
  return body.access_token;
}

async function graphGet(token: string, url: string): Promise<Response> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Mail request failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  return response;
}

const mailboxUrl = () => `${GRAPH}/users/${encodeURIComponent(setting("MAIL_MAILBOX"))}`;

/** Attachment details (never the file itself) of the newest `limit` inbox mails, newest first. */
export async function listAttachments(limit = 50, unreadOnly = false): Promise<MailAttachment[]> {
  const token = await graphToken();
  const filter = unreadOnly ? "$filter=isRead eq false&" : "";
  const query = `${filter}$top=${limit}&$select=subject,from,receivedDateTime,isRead&$expand=attachments($select=name,size)&$orderby=receivedDateTime desc`;
  const body = (await (await graphGet(token, `${mailboxUrl()}/mailFolders/inbox/messages?${query}`)).json()) as {
    value: { id: string; subject: string | null; from?: { emailAddress?: { address?: string } }; receivedDateTime: string; isRead: boolean; attachments?: { id: string; name: string; size: number }[] }[];
  };
  return body.value.flatMap((message) =>
    (message.attachments ?? []).map((attachment) => ({
      messageId: message.id,
      attachmentId: attachment.id,
      name: attachment.name,
      size: attachment.size,
      sender: message.from?.emailAddress?.address ?? "",
      subject: message.subject ?? "",
      received: message.receivedDateTime,
      isRead: message.isRead,
    })),
  );
}

export async function downloadAttachment(attachment: Pick<MailAttachment, "messageId" | "attachmentId">): Promise<Buffer> {
  const token = await graphToken();
  const response = await graphGet(token, `${mailboxUrl()}/messages/${attachment.messageId}/attachments/${attachment.attachmentId}/$value`);
  return Buffer.from(await response.arrayBuffer());
}

/** Needs the Mail.ReadWrite application permission (Mail.Read alone is refused). */
export async function markMessageRead(messageId: string): Promise<void> {
  const response = await fetch(`${mailboxUrl()}/messages/${messageId}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${await graphToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ isRead: true }),
  });
  if (!response.ok) throw new Error(`Could not mark the mail read (${response.status}): ${(await response.text()).slice(0, 160)}`);
}
