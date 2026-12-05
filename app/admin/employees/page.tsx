import { Page } from "@/components/admin/Page";
import { DepartmentMapping } from "@/components/admin/DepartmentMapping";
import { Card } from "@/components/admin/ui/card";
import { UploadEmployees } from "@/components/admin/UploadEmployees";
import { UploadSettlements } from "@/components/admin/UploadSettlements";

export const metadata = { title: "HR & staff setup · One Transind" };

export default function Employees() {
  return (
    <Page title="HR & staff setup" description="Link department names from HR Excel files to companies, or upload new-hire, leaver, and settlement lists.">
      <Card className="space-y-3 p-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Upload staff lists (new hires &amp; leavers)</h2>
          <p className="text-xs text-muted-foreground">
            Select your new-hires workbook, leavers workbook, or both together. Re-uploading updates existing people by Employee ID.
            Expected columns: Emp ID, Employee Name, Joining Date, Department, Designation, Nationality (NATIONALITY_DESC), Resign Date (RESIGN_DATE).
          </p>
        </div>
        <UploadEmployees />
      </Card>
      <Card className="space-y-3 p-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Upload employee settlement payments</h2>
          <p className="text-xs text-muted-foreground">
            Upload the HR settlements ledger. Re-uploading replaces payments only for the dates included in the file.
            Expected columns: Upload Date, Emp #, Emp Name, Division, Settlement Type, Account, Amount, Scheduled Date, Card Type.
          </p>
        </div>
        <UploadSettlements />
      </Card>
      <DepartmentMapping />
    </Page>
  );
}
