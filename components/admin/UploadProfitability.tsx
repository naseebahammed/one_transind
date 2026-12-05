"use client";
import { useActionState } from "react";
import { uploadProfitability, type ProfitabilityUploadState } from "@/app/admin/logistics/actions";
import { FileDropzone } from "@/components/admin/FileDropzone";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { NativeSelect } from "@/components/admin/ui/native-select";
import { PROFITABILITY_LINES } from "@/lib/profitability";

export function UploadProfitability() {
  const [s, act, pending] = useActionState<ProfitabilityUploadState, FormData>(uploadProfitability, {});
  return (
    <form action={act} className="flex flex-wrap items-end gap-2.5">
      <div className="space-y-1">
        <Label htmlFor="profitability-line" className="text-xs text-muted-foreground">
          Business line
        </Label>
        <NativeSelect id="profitability-line" name="line" required>
          {PROFITABILITY_LINES.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="profitability-year" className="text-xs text-muted-foreground">
          Year
        </Label>
        <Input id="profitability-year" type="number" name="year" required min={2000} defaultValue={new Date().getFullYear()} className="w-24" />
      </div>
      <FileDropzone name="file" accept=".xlsx" ariaLabel="Profitability file" disabled={pending} resetToken={s.ok ? s : undefined} />
      <Button type="submit" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
      {s.error && <span role="alert" className="self-center text-sm text-destructive">{s.error}</span>}
      {s.ok && <span role="status" className="self-center text-sm text-success">{s.ok}</span>}
    </form>
  );
}
