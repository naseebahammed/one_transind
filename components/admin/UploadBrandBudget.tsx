"use client";
import { useActionState } from "react";
import { uploadBrandBudget, type BrandBudgetUploadState } from "@/app/admin/finance/budget-actions";
import { FileDropzone } from "@/components/admin/FileDropzone";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { NativeSelect } from "@/components/admin/ui/native-select";

export function UploadBrandBudget() {
  const [s, act, pending] = useActionState<BrandBudgetUploadState, FormData>(uploadBrandBudget, {});
  return (
    <form action={act} className="flex flex-wrap items-end gap-2.5">
      <div className="space-y-1">
        <Label htmlFor="brand-budget-kind" className="text-xs text-muted-foreground">
          Budget format
        </Label>
        <NativeSelect id="brand-budget-kind" name="kind" required>
          <option value="year">Yearly brand plan</option>
          <option value="month">Monthly plan</option>
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="brand-budget-year" className="text-xs text-muted-foreground">
          Year
        </Label>
        <Input id="brand-budget-year" type="number" name="year" required min={2000} defaultValue={new Date().getFullYear() + 1} className="w-24" />
      </div>
      <FileDropzone name="file" accept=".xlsx" ariaLabel="Budget file" disabled={pending} resetToken={s.ok ? s : undefined} />
      <Button type="submit" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
      {s.error && <span role="alert" className="self-center text-sm text-destructive">{s.error}</span>}
      {s.ok && <span role="status" className="self-center text-sm text-success">{s.ok}</span>}
    </form>
  );
}
