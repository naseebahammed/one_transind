"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";

export function BankSelect({
  banks,
  value,
  tab,
  range,
  label,
  allLabel,
}: {
  banks: string[];
  value: string | null;
  tab: string;
  range?: string;
  label: string;
  allLabel: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label className="ctl" data-pending={pending ? "true" : undefined} aria-busy={pending}>
      {label}
      <select
        value={value ?? ""}
        onChange={(e) => {
          const query = new URLSearchParams();
          if (tab) query.set("tab", tab);
          if (e.target.value) query.set("bank", e.target.value);
          if (tab === "trend" && range) query.set("range", range);
          startTransition(() => router.push(`/finance/banks?${query.toString()}`));
        }}
      >
        <option value="">{allLabel}</option>
        {banks.map((b) => (
          <option key={b} value={b}>{b}</option>
        ))}
      </select>
      {pending && <span className="ctl-spin" aria-hidden="true" />}
    </label>
  );
}
