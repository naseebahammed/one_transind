import Link from "next/link";

// The v2 pages sit outside the (app) layout, so this gives the page its own frame: width, padding and a way back.
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6">
      <Link href="/dashboard" className="mb-3 inline-block text-xs text-[var(--muted)] hover:text-[var(--ink)]">← One Transind</Link>
      {children}
    </main>
  );
}
