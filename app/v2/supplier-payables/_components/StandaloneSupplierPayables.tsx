"use client";

import Link from "next/link";
import type { SupplierPayablesData } from "../../trading-distribution/_lib/types";
import { SupplierPayablesTab } from "../../trading-distribution/_components/tabs/FinanceTabs";
import "../../trading-distribution/_components/trading-distribution.css";

export function StandaloneSupplierPayables({ payables }: { payables: SupplierPayablesData }) {
  return (
    <div className="v2td">
      <header className="v2td-head">
        <div className="v2td-head-left">
          <Link href="/v2/trading-distribution" className="v2td-back">
            ← Trading &amp; Distribution
          </Link>
          <h1>Supplier Payables Dashboard</h1>
        </div>
      </header>
      <main className="v2td-main">
        <SupplierPayablesTab payables={payables} />
      </main>
    </div>
  );
}
