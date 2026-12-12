"use client";
import { useActionState } from "react";
import { uploadBankPosition, type BankPositionUploadState } from "@/app/admin/finance/bank-actions";
import { FileDropzone } from "@/components/admin/FileDropzone";
import { Button } from "@/components/admin/ui/button";

export function UploadBankPosition() {
  const [s, act, pending] = useActionState<BankPositionUploadState, FormData>(uploadBankPosition, {});
  return (
    <form action={act} className="flex flex-wrap items-start gap-2">
      <FileDropzone name="file" accept=".xlsx" ariaLabel="Bank position file" disabled={pending} resetToken={s.ok ? s : undefined} />
      <label className="flex flex-col text-xs text-muted-foreground">As-of date (optional)
        <input type="date" name="asOf" disabled={pending} className="rounded-md border px-2 py-1 text-sm text-foreground" />
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Uploading..." : "Upload"}</Button>
      {s.error && <span role="alert" className="self-center text-sm text-destructive">{s.error}</span>}
      {s.ok && <span role="status" className="self-center text-sm text-success">{s.ok}</span>}
    </form>
  );
}
