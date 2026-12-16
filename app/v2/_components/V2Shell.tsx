import Link from "next/link";
import "../trading-distribution/_components/trading-distribution.css";
import { NAV_CATEGORIES } from "../trading-distribution/_lib/nav";

// Wraps a page in the v2 dashboard look: navy header, the same category bar as the dashboard (P&L active), light theme.
export function V2Shell({ title, active, children }: { title: string; active: "/v2/pnl" | "/v2/pnl-trading"; children: React.ReactNode }) {
  return (
    <div className="v2td v2td-themed">
      <header className="v2td-head">
        <div className="v2td-head-left">
          <Link href="/dashboard" className="v2td-back">← One Transind</Link>
          <h1>{title}</h1>
        </div>
      </header>
      <div className="v2td-nav-wrap">
        <nav className="v2td-catbar" aria-label="Dashboard categories">
          {NAV_CATEGORIES.map((cat) => (
            <Link key={cat.id} href="/v2/trading-distribution">
              <span>{cat.label}</span>
              <span className="v2td-cat-count">{cat.tabs.length}</span>
            </Link>
          ))}
          <Link href="/v2/pnl" className="on">
            <span>P&amp;L</span>
            <span className="v2td-cat-count">2</span>
          </Link>
        </nav>
        <nav className="v2td-subbar" aria-label="P&L views">
          <Link href="/v2/pnl" className={active === "/v2/pnl" ? "on" : undefined}>Monthly P&amp;L</Link>
          <Link href="/v2/pnl-trading" className={active === "/v2/pnl-trading" ? "on" : undefined}>Trading P&amp;L</Link>
        </nav>
      </div>
      <main className="v2td-main">{children}</main>
    </div>
  );
}
