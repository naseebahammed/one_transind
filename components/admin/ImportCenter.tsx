"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2, Download, Landmark, Truck, Users } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Label } from "@/components/admin/ui/label";
import { NativeSelect } from "@/components/admin/ui/native-select";
import { UploadBankPosition } from "@/components/admin/UploadBankPosition";
import { UploadBrandBudget } from "@/components/admin/UploadBrandBudget";
import { UploadEmployees } from "@/components/admin/UploadEmployees";
import { UploadPosReports } from "@/components/admin/UploadPosReports";
import { UploadProfitability } from "@/components/admin/UploadProfitability";
import { REPORT_UPLOAD_TYPES, UploadReport, type ReportUploadTypeKey } from "@/components/admin/UploadReport";
import { UploadSettlements } from "@/components/admin/UploadSettlements";
import { UploadSupplierAgeing } from "@/components/admin/UploadSupplierAgeing";
import { UploadCustomerRebate, UploadSalesExpense } from "@/components/admin/UploadTradingReports";

export type ImportCompany = {
  id: number;
  name: string;
  sector: string;
  sectorName: string;
};

type TabKey = "all" | "company" | "finance" | "operations" | "hr";

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "All categories" },
  { key: "company", label: "Company reports" },
  { key: "finance", label: "Finance & banking" },
  { key: "operations", label: "Retail & logistics" },
  { key: "hr", label: "HR & staff" },
];

const STAFF_SAMPLE_CSV =
  "data:text/csv;charset=utf-8," +
  encodeURIComponent(
    "Emp ID,Employee Name,Joining Date,Department,Designation,NATIONALITY_DESC,RESIGN_DATE\n1001,Sample Employee,2025-03-01,Operations,Coordinator,Qatar,\n",
  );

const SETTLEMENTS_SAMPLE_CSV =
  "data:text/csv;charset=utf-8," +
  encodeURIComponent(
    "UPLOAD DATE,EMP #,EMP NAME,DIVISION,SETTLEMENT TYPE,ACCOUNT,AMOUNT,SCHEDULED DATE,CARD TYPE\n2026-01-15,1001,Sample Employee,Trading,Leave Salary,QNB,4500.00,2026-01-20,Bank Transfer\n",
  );

function isValidTab(raw?: string): raw is TabKey {
  return raw === "all" || raw === "company" || raw === "finance" || raw === "operations" || raw === "hr";
}

function isValidReportType(raw?: string): raw is ReportUploadTypeKey {
  return Boolean(raw && raw in REPORT_UPLOAD_TYPES);
}

export function ImportCenter({
  companies,
  initialCompanyId,
  initialReportType,
  initialTab,
}: {
  companies: ImportCompany[];
  initialCompanyId?: string;
  initialReportType?: string;
  initialTab?: string;
}) {
  const defaultTab: TabKey = isValidTab(initialTab)
    ? initialTab
    : initialCompanyId || initialReportType
      ? "company"
      : "all";

  const defaultCompany =
    companies.find((c) => String(c.id) === initialCompanyId) ?? companies[0];

  const [tab, setTab] = useState<TabKey>(defaultTab);
  const [companyId, setCompanyId] = useState<string>(defaultCompany ? String(defaultCompany.id) : "");

  const selected = companies.find((c) => String(c.id) === companyId) ?? companies[0];
  const sectors = [...new Set(companies.map((c) => c.sectorName))].sort((a, b) => a.localeCompare(b));
  const show = (section: Exclude<TabKey, "all">) => tab === "all" || tab === section;
  const preferredReportType: ReportUploadTypeKey = isValidReportType(initialReportType) ? initialReportType : "pnl";

  return (
    <div className="space-y-6">
      <Card compact className="flex-row flex-wrap items-center gap-2 px-4">
        <span className="text-xs font-medium text-muted-foreground">Filter category</span>
        {TABS.map((t) => (
          <Button
            key={t.key}
            type="button"
            size="sm"
            variant={tab === t.key ? "secondary" : "outline"}
            onClick={() => setTab(t.key)}
            aria-pressed={tab === t.key}
          >
            {t.label}
          </Button>
        ))}
      </Card>

      {show("company") && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="size-4 text-primary" aria-hidden="true" />
                <CardTitle>Company reports</CardTitle>
              </div>
              {selected && (
                <Button asChild size="sm" variant="outline">
                  <Link href={`/admin/companies/${selected.id}`}>Open company workspace</Link>
                </Button>
              )}
            </div>
            <CardDescription>
              Select a company first, then choose the report type to download its template or upload a completed Excel / CSV file.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/25 p-3">
                  <Label htmlFor="import-company" className="text-sm font-semibold">
                    Company
                  </Label>
                  <NativeSelect
                    id="import-company"
                    value={String(selected.id)}
                    onChange={(e) => setCompanyId(e.target.value)}
                    className="min-w-64 bg-card"
                  >
                    {sectors.map((sectorLabel) => (
                      <optgroup key={sectorLabel} label={sectorLabel}>
                        {companies
                          .filter((c) => c.sectorName === sectorLabel)
                          .map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                      </optgroup>
                    ))}
                  </NativeSelect>
                  <Badge variant="info">{selected.sectorName}</Badge>
                </div>
                <UploadReport
                  key={`${selected.id}-${preferredReportType}`}
                  companyId={selected.id}
                  sector={selected.sector}
                  initialType={preferredReportType}
                  showCompanyWorkspaceLink
                />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">No active companies found.</p>
            )}
          </CardContent>
        </Card>
      )}

      {show("finance") && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Landmark className="size-4 text-primary" aria-hidden="true" />
              <CardTitle>Finance &amp; banking</CardTitle>
            </div>
            <CardDescription>Group-wide supplier payables ageing, daily bank facility positions, and brand budgets.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            <div className="space-y-2 pb-4">
              <div className="text-sm font-semibold">Supplier ageing (payables)</div>
              <p className="text-xs text-muted-foreground">Choose the ageing cutoff date and upload the supplier payables Excel workbook.</p>
              <UploadSupplierAgeing />
            </div>
            <div className="space-y-2 py-4">
              <div className="text-sm font-semibold">Bank position</div>
              <p className="text-xs text-muted-foreground">Upload an Excel workbook containing the dated daily bank facility sheet.</p>
              <UploadBankPosition />
            </div>
            <div className="space-y-2 py-4">
              <div className="text-sm font-semibold">Customer rebates (Trading &amp; Distribution)</div>
              <p className="text-xs text-muted-foreground">Upload the Customerwise Sales rebate / progressive rebate workbook. The period is read from the file.</p>
              <UploadCustomerRebate />
            </div>
            <div className="space-y-2 py-4">
              <div className="text-sm font-semibold">Sales expenses (Trading &amp; Distribution)</div>
              <p className="text-xs text-muted-foreground">Choose the month and upload the sales expense workbook (customer and ledger sheets).</p>
              <UploadSalesExpense />
            </div>
            <div className="space-y-2 pt-4">
              <div className="text-sm font-semibold">Brand budget (Trading &amp; Distribution)</div>
              <p className="text-xs text-muted-foreground">Upload either the annual brand plan or monthly brand target breakdown.</p>
              <UploadBrandBudget />
            </div>
          </CardContent>
        </Card>
      )}

      {show("operations") && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Truck className="size-4 text-primary" aria-hidden="true" />
              <CardTitle>Retail &amp; logistics</CardTitle>
            </div>
            <CardDescription>Monthly point-of-sale exports and logistics business-line profitability workbooks.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            <div className="space-y-2 pb-4">
              <div className="text-sm font-semibold">Retail POS reports (Dukan &amp; Top Perfumes)</div>
              <p className="text-xs text-muted-foreground">Drop one or multiple monthly .xls or .csv POS files at once; existing months are replaced cleanly.</p>
              <UploadPosReports />
            </div>
            <div className="space-y-2 pt-4">
              <div className="text-sm font-semibold">Logistics profitability</div>
              <p className="text-xs text-muted-foreground">Select the logistics business line and year before uploading its profitability workbook.</p>
              <UploadProfitability />
            </div>
          </CardContent>
        </Card>
      )}

      {show("hr") && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="size-4 text-primary" aria-hidden="true" />
                <CardTitle>HR &amp; staff</CardTitle>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/employees">Map HR departments</Link>
              </Button>
            </div>
            <CardDescription>New-hire and leaver lists plus employee settlement payment ledgers.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            <div className="space-y-2.5 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">Staff lists (new hires &amp; leavers)</div>
                  <p className="text-xs text-muted-foreground">
                    Upload new hires, leavers, or both files together (.xlsx or .csv). Existing employee IDs are updated in place.
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={STAFF_SAMPLE_CSV} download="staff-list-sample.csv">
                    <Download className="size-3.5" />
                    Sample headers (.csv)
                  </a>
                </Button>
              </div>
              <UploadEmployees />
            </div>
            <div className="space-y-2.5 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">Employee settlement payments</div>
                  <p className="text-xs text-muted-foreground">
                    Upload the Excel (.xlsx) settlements ledger. Replaces settlement rows only for the upload dates in the sheet.
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={SETTLEMENTS_SAMPLE_CSV} download="settlements-sample.csv">
                    <Download className="size-3.5" />
                    Sample columns (.csv)
                  </a>
                </Button>
              </div>
              <UploadSettlements />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
