"use client";
import { useActionState } from "react";
import { uploadSupplierAgeing, type SupplierAgeingUploadState } from "@/app/admin/finance/actions";
import { FileDropzone } from "@/components/admin/FileDropzone";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";

export function UploadSupplierAgeing() {
  const [s, act, pending] = useActionState<SupplierAgeingUploadState, FormData>(uploadSupplierAgeing, {});
  return (
    <form action={act} className="flex flex-wrap items-end gap-2.5">
      <div className="space-y-1">
        <Label htmlFor="supplier-ageing-date" className="text-xs text-muted-foreground">
          Statement date
        </Label>
        <Input id="supplier-ageing-date" type="date" name="asOf" required className="w-40" />
      </div>
      <FileDropzone name="file" accept=".xlsx" ariaLabel="Supplier ageing file" disabled={pending} resetToken={s.ok ? s : undefined} />
      <Button type="submit" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
      {s.error && <span role="alert" className="self-center text-sm text-destructive">{s.error}</span>}
      {s.ok && <span role="status" className="self-center text-sm text-success">{s.ok}</span>}
    </form>
  );
}
