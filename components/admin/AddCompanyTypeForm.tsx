"use client";
import { useActionState } from "react";
import { addPropertyType, type PropertyTypeState } from "@/app/admin/company-types/actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";

export function AddCompanyTypeForm() {
  const [state, action, pending] = useActionState(addPropertyType, {} as PropertyTypeState);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <Input name="name" required maxLength={60} placeholder="New property or business type (e.g. Hotel, Retail)" aria-label="New property or business type" className="max-w-sm" />
      <Button type="submit" disabled={pending}>Add type</Button>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
