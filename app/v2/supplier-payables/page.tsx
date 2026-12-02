import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/guard";

export const metadata = { title: "Supplier Payables Dashboard · One Transind" };

export default function Page() {
  return <Suspense fallback={null}><Content /></Suspense>;
}

// Ported as is: the HTML page only ever showed this notice (the Trading dashboard's Supplier Payables tab shows this page in a frame).
async function Content() {
  await connection();
  await requireUser("trading");
  return (
    <main role="alert" style={{ maxWidth: 520, margin: "60px auto", padding: 20, background: "#fff7e6", border: "1px solid #f1d49b", borderRadius: 8, textAlign: "center", color: "#1c2430", font: '13px/1.4 "Segoe UI", system-ui, Arial, sans-serif' }}>
      <h2 style={{ margin: "0 0 6px", fontSize: 16 }}>Something went wrong</h2>
      Supplier payables could not be loaded right now. Please try again later.
    </main>
  );
}
