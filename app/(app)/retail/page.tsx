import Link from "next/link";
import { SECTOR } from "@/lib/org";
import { SectorSales } from "@/components/SectorSales";

export const metadata = { title: "Hypermarkets & Retail · One Transind" };

export default function Page({ searchParams }: { searchParams: Promise<{ year?: string; company?: string }> }) {
  return <><p style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><Link href="/retail/daily" className="btn" style={{ textDecoration: "none" }}>Daily sales →</Link><Link href="/retail/pos" className="btn" style={{ textDecoration: "none" }}>POS reports: Dukan and Top Perfumes →</Link></p><SectorSales searchParams={searchParams} sector={SECTOR.retail} path="/retail" title="Hypermarkets & Retail" /></>;
}
