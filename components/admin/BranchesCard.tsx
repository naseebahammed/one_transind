"use client";
import { useActionState } from "react";
import { addBranch, setHasBranches, toggleBranch, type BranchState } from "@/app/admin/companies/branch-actions";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent } from "@/components/admin/ui/card";
import { Input } from "@/components/admin/ui/input";
import { Switch } from "@/components/admin/ui/switch";
import type { Branch } from "@/lib/branches";

export function BranchesCard({ companyId, enabled, branches }: { companyId: number; enabled: boolean; branches: Branch[] }) {
  const [state, action, pending] = useActionState(addBranch.bind(null, companyId), {} as BranchState);
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Branches &amp; outlets</h2>
            <p className="text-xs text-muted-foreground">
              Enable when this company tracks daily sales or monthly figures separately per branch or restaurant outlet.
            </p>
          </div>
          <form action={setHasBranches} className="flex items-center gap-2">
            <input type="hidden" name="id" value={companyId} />
            {!enabled && <input type="hidden" name="enabled" value="on" />}
            <span className="text-xs font-medium text-muted-foreground">
              {enabled ? "Branches enabled" : "Single company"}
            </span>
            <Switch type="submit" checked={enabled} aria-label="Toggle whether this company has branches" />
          </form>
        </div>

        {enabled && (
          <>
            {branches.length === 0 && (
              <p className="text-sm text-muted-foreground">No branches added yet. Figures are kept for the whole company until a branch is added.</p>
            )}
            {branches.length > 0 && (
              <ul className="divide-y rounded-lg border px-3">
                {branches.map((branch) => (
                  <li key={branch.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="font-medium">{branch.name}</span>
                    <Badge variant={branch.active ? "success" : "neutral"}>
                      {branch.active ? "Active" : "Inactive"}
                    </Badge>
                    <form action={toggleBranch} className="ml-auto">
                      <input type="hidden" name="id" value={branch.id} />
                      <Button type="submit" variant="outline" size="sm">
                        {branch.active ? "Deactivate" : "Activate"}
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <form action={action} className="flex flex-wrap items-center gap-2">
              <Input name="name" required maxLength={60} placeholder="New branch or outlet name" aria-label="New branch name" className="max-w-xs" />
              <Button type="submit" size="sm" disabled={pending}>
                {pending ? "Adding…" : "Add branch"}
              </Button>
              {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
