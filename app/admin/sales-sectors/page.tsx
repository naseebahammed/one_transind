import { Eye, EyeOff } from "lucide-react";
import { Page } from "@/components/admin/Page";
import { SaveButton } from "@/components/admin/SaveButton";
import { Badge } from "@/components/admin/ui/badge";
import { Input } from "@/components/admin/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";
import { NativeSelect } from "@/components/admin/ui/native-select";
import { listSectors } from "@/lib/sectors";
import { getSales } from "./data";
import { assignSalesSector, saveSalesSector, toggleSalesSector } from "./actions";

export default function SalesSectors() {
  return (
    <Page title="ERP sales mapping" description="Map ERP sales department codes to friendly display names and business sectors, or hide internal codes from the Sales page.">
      <List />
    </Page>
  );
}

async function List() {
  const [rows, sectors] = await Promise.all([getSales(), listSectors()]);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>ERP code</TableHead>
          <TableHead>Name in ERP</TableHead>
          <TableHead>Dashboard display name</TableHead>
          <TableHead>Business sector</TableHead>
          <TableHead className="text-right">Sales page status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.code} className={r.hidden ? "opacity-65" : undefined}>
            <TableCell className="font-mono text-xs text-muted-foreground">{r.code}</TableCell>
            <TableCell className="font-medium">{r.db}</TableCell>
            <TableCell>
              <form action={saveSalesSector} className="flex max-w-sm items-center gap-2">
                <input type="hidden" name="code" value={r.code} />
                <Input name="label" defaultValue={r.label ?? ""} placeholder={r.db} maxLength={60} aria-label={`Display name for ${r.db}`} className="h-8" />
                <SaveButton variant="outline" size="sm" />
              </form>
            </TableCell>
            <TableCell>
              <form action={assignSalesSector} className="flex max-w-xs items-center gap-2">
                <input type="hidden" name="code" value={r.code} />
                <NativeSelect name="sector" defaultValue={r.sector} aria-label={`Sector for ${r.db}`} className="h-8">
                  <option value="">Unassigned</option>
                  {sectors.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                </NativeSelect>
                <SaveButton variant="outline" size="sm" />
              </form>
            </TableCell>
            <TableCell className="text-right">
              <div className="inline-flex items-center justify-end gap-2">
                <Badge variant={r.hidden ? "neutral" : "success"}>
                  {r.hidden ? (
                    <>
                      <EyeOff className="size-3" />
                      Hidden
                    </>
                  ) : (
                    <>
                      <Eye className="size-3" />
                      Visible
                    </>
                  )}
                </Badge>
                <form action={toggleSalesSector} className="inline-flex">
                  <input type="hidden" name="code" value={r.code} />
                  <SaveButton
                    variant="outline"
                    size="sm"
                    pendingLabel="Saving…"
                    showSavedState={false}
                    title={r.hidden ? `Show ${r.db} on the Sales page` : `Hide ${r.db} from the Sales page`}
                  >
                    {r.hidden ? "Show" : "Hide"}
                  </SaveButton>
                </form>
              </div>
            </TableCell>
          </TableRow>
        ))}
        {!rows.length && <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">No departments found.</TableCell></TableRow>}
      </TableBody>
    </Table>
  );
}
