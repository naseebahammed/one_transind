import { Page } from "@/components/admin/Page";
import { SaveButton } from "@/components/admin/SaveButton";
import { runMailImport, type MailImportLine } from "@/lib/mail-import";
import { checkMailNow } from "./actions";

export default function MailImportPage() {
  return (
    <Page
      title="Mail import"
      description="Reports mailed to the reports mailbox, and whether each one could be read and mapped to an importer."
      action={<form action={checkMailNow}><SaveButton pendingLabel="Checking…" showSavedState={false}>Check mail now</SaveButton></form>}
    >
      <Content />
    </Page>
  );
}

const ATTENTION = new Set<MailImportLine["status"]>(["no rule", "skipped", "would fail", "failed", "mark failed"]);

async function Content() {
  let lines: MailImportLine[];
  try {
    lines = await runMailImport(false); // dry run: reads the mailbox, writes nothing
  } catch (error) {
    return <p className="rounded-xl border bg-card p-4 text-sm text-destructive">Could not read the mailbox: {(error as Error).message}</p>;
  }
  const failedBefore = (l: MailImportLine) => l.status === "already done" && l.note !== "";
  const attention = lines.filter((l) => ATTENTION.has(l.status) || failedBefore(l));
  const waiting = lines.filter((l) => l.status === "would load" || l.status === "would mark read");
  const done = lines.filter((l) => l.status === "already done" && l.note === "");
  return (
    <div className="space-y-6">
      <Section title={`Needs attention (${attention.length})`} hint="Could not be read or mapped. The mail stays unread." lines={attention} />
      <Section title={`Waiting for the next check (${waiting.length})`} hint="Mapped, not loaded yet." lines={waiting} />
      <Section title={`Imported (${done.length})`} hint="Loaded already." lines={done} />
    </div>
  );
}

function reason(l: MailImportLine) {
  if (l.status === "no rule") return "No importer for this file yet";
  return l.note;
}

function Section({ title, hint, lines }: { title: string; hint: string; lines: MailImportLine[] }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="border-b bg-muted/50 px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {lines.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <div className="divide-y text-sm">
          {lines.map((l, i) => (
            <div key={i} className="grid gap-1 px-4 py-2 sm:grid-cols-[9rem_14rem_1fr]">
              <span className="text-muted-foreground">{l.received.slice(0, 16).replace("T", " ")}</span>
              <span className="truncate text-muted-foreground" title={l.sender}>{l.sender}</span>
              <span>
                <span className="font-medium">{l.file}</span>
                {l.rule && <span className="text-muted-foreground"> · {l.rule}</span>}
                {reason(l) && <span className="block text-xs text-muted-foreground">{reason(l)}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
