import { anthropicConfig } from "@/lib/server-config";

if (typeof window !== "undefined") {
  throw new Error("lib/ask-ai.ts is server-only and must never run in the browser.");
}

export function hasAnthropicKey(): boolean {
  return Boolean(anthropicConfig().apiKey);
}

export async function askAnalyst(
  data: string,
  question: string,
): Promise<{ answer: string } | { error: string; status: number }> {
  const { apiKey, model } = anthropicConfig();
  if (!apiKey) return { error: "Ask AI is not configured.", status: 503 };

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      system:
        "You are the analyst for One Transind's sales dashboard. Answer concisely using only the data below; if it does not cover the question, say so. Amounts are in QAR.\n\nDATA:\n" +
        data,
      messages: [{ role: "user", content: question }],
    }),
  }).catch(() => null);

  if (!res) return { error: "Claude did not answer in time", status: 504 };
  if (!res.ok) return { error: `Claude error ${res.status}`, status: 502 };
  const body = await res.json().catch(() => null);
  if (!body) return { error: "Claude sent an unreadable reply", status: 502 };
  return { answer: body.content?.find((block: { type: string }) => block.type === "text")?.text ?? "" };
}

