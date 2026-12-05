import { createDepartment, deleteDepartment, linkDepartment } from "@/app/admin/employees/actions";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { DepartmentLinkSelect } from "@/components/admin/DepartmentLinkSelect";
import { Button } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";
import { Input } from "@/components/admin/ui/input";
import { NativeSelect } from "@/components/admin/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";
import { listCompanies } from "@/lib/companies";
import { listDepartments, listSourceNames } from "@/lib/employee-records";

/** The two admin cards: create departments under companies, then link each staff-file department text to one. */
export async function DepartmentMapping() {
  const [companies, departments, names] = await Promise.all([listCompanies(), listDepartments(), listSourceNames()]);
  const groups = companies
    .map((c) => ({ company: c.name, departments: departments.filter((d) => d.companyId === c.id) }))
    .filter((g) => g.departments.length);
  return (
    <>
      <Card className="space-y-3 p-4">
        <div className="space-y-0.5">
          <h2 className="font-semibold">Step 1: Company departments</h2>
          <p className="text-xs text-muted-foreground">Create the clean department names that belong under each company.</p>
        </div>
        <form action={createDepartment} className="flex flex-wrap items-center gap-2">
          <NativeSelect name="companyId" required aria-label="Company">
            <option value="">Select company…</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <Input name="name" required maxLength={80} placeholder="New department name" aria-label="New department name" className="max-w-xs" />
          <Button type="submit">Add department</Button>
        </form>
        {groups.length ? (
          groups.map((g) => (
            <div key={g.company} className="text-sm">
              <p className="font-medium">{g.company}</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {g.departments.map((d) => (
                  <li key={d.id}>
                    <form action={deleteDepartment} className="flex items-center gap-1.5 rounded-md border bg-muted/20 px-2.5 py-1">
                      <input type="hidden" name="id" value={d.id} />
                      <span>{d.name}</span>
                      <ConfirmButton
                        message={`Remove ${d.name}? Staff-file departments linked to it become unlinked.`}
                        variant="ghost"
                        size="icon-sm"
                        className="size-5 text-muted-foreground hover:text-destructive"
                        aria-label={`Remove ${d.name}`}
                      >
                        ×
                      </ConfirmButton>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">No departments created yet.</p>
        )}
      </Card>

      <Card flush>
        <div className="space-y-0.5 border-b px-4 py-3">
          <h2 className="font-semibold">Step 2: Match HR Excel department names</h2>
          <p className="text-xs text-muted-foreground">
            Choose which company department each raw spelling from the HR Excel files belongs to. Unlinked names appear as Unassigned on the HR dashboard.
          </p>
        </div>
        {names.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name in HR staff file</TableHead>
                <TableHead className="w-28 text-right">Employees</TableHead>
                <TableHead className="w-80">Linked company department</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {names.map((n) => (
                <TableRow key={n.name}>
                  <TableCell className="font-medium">{n.name || "(blank)"}</TableCell>
                  <TableCell className="text-right tabular-nums">{n.people}</TableCell>
                  <TableCell>
                    <form action={linkDepartment}>
                      <input type="hidden" name="name" value={n.name} />
                      <DepartmentLinkSelect value={n.departmentId} groups={groups} />
                    </form>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="px-4 py-6 text-sm text-muted-foreground">Upload the staff lists above first.</p>
        )}
      </Card>
    </>
  );
}
