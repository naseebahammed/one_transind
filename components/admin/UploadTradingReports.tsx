"use client";
import { useActionState } from "react";
import { uploadCustomerRebate, uploadSalesExpense, type TradingReportUploadState } from "@/app/admin/finance/trading-report-actions";
import { FileDropzone } from "@/components/admin/FileDropzone";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";

export function UploadCustomerRebate() {
  const [s, act, pending] = useActionState<TradingReportUploadState, FormData>(uploadCustomerRebate, {});
  return (
    <form action={act} className="flex flex-wrap items-start gap-2">
      <FileDropzone name="file" accept=".xlsx" ariaLabel="Customer rebate file" disabled={pending} resetToken={s.ok ? s : undefined} />
      <Button type="submit" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
      {s.error && <span role="alert" className="self-center text-sm text-destructive">{s.error}</span>}
      {s.ok && <span role="status" className="self-center text-sm text-success">{s.ok}</span>}
    </form>
  );
}

export function UploadSalesExpense() {
  const [s, act, pending] = useActionState<TradingReportUploadState, FormData>(uploadSalesExpense, {});
  return (
    <form action={act} className="flex flex-wrap items-end gap-2.5">
      <div className="space-y-1">
        <Label htmlFor="sales-expense-month" className="text-xs text-muted-foreground">
          Report month
        </Label>
        <Input id="sales-expense-month" type="month" name="month" required className="w-40" />
      </div>
      <FileDropzone name="file" accept=".xlsx" ariaLabel="Sales expense file" disabled={pending} resetToken={s.ok ? s : undefined} />
      <Button type="submit" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
      {s.error && <span role="alert" className="self-center text-sm text-destructive">{s.error}</span>}
      {s.ok && <span role="status" className="self-center text-sm text-success">{s.ok}</span>}
    </form>
  );
}
