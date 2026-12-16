import Link from "next/link";
import "../trading-distribution/_components/trading-distribution.css";
import { NAV_CATEGORIES } from "../trading-distribution/_lib/nav";

// Wraps a page in the v2 dashboard look: navy header, the same category bar as the dashboard (P&L active), light theme.
export function V2Shell({ title, children }: { title: string; active?: "/v2/pnl-trading"; children: React.ReactNode }) {
  return (
    <div className="v2td v2td-themed">
      <header className="v2td-head">
        <div className="v2td-head-left">
          <Link href="/dashboard" className="v2td-back">← One Transind</Link>
          <h1>{title}</h1>
        </div>
      </header>
      <div className="v2td-nav-wrap">
        <nav className="v2td-catbar" style={{ borderBottom: 0 }} aria-label="Dashboard categories">
          {NAV_CATEGORIES.map((cat) => (
            <Link key={cat.id} href="/v2/trading-distribution">
              <span>{cat.label}</span>
              <span className="v2td-cat-count">{cat.tabs.length}</span>
            </Link>
          ))}
          <Link href="/v2/pnl-trading" className="on">
            <span>P&amp;L</span>
          </Link>
        </nav>
      </div>
      <main className="v2td-main">{children}</main>
    </div>
  );
}
