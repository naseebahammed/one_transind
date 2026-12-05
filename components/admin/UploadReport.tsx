"use client";
import { SECTOR } from "@/lib/org";
import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Download, Upload } from "lucide-react";
import { uploadReport, type UploadState } from "@/app/admin/al-manzil/actions";
import { FileDropzone } from "@/components/admin/FileDropzone";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { NativeSelect } from "@/components/admin/ui/native-select";
import { MONTHS } from "@/lib/company-data";

export const REPORT_UPLOAD_TYPES = {
  pnl: {
    label: "P&L statement",
    accept: ".xlsx,.csv",
    hint: "Excel or CSV with month columns (uses the first visible sheet). Only months with figures in your file replace existing months; blank months stay untouched. Every account must exist in Chart of accounts.",
  },
  daily: {
    label: "Daily stay / monthly sales report",
    accept: ".csv,.xlsx",
    hint: "Excel or CSV matching the downloaded template columns. Days included in the file replace those same days on record.",
  },
  units: {
    label: "Unit-type breakdown (1 BHK / 2 BHK)",
    accept: ".xlsx,.csv",
    hint: "Excel or CSV report split by unit type (availability, long/short stay, and room revenue in QAR). Months in the file replace those months on record.",
  },
  receipts: {
    label: "Daily sales deposit",
    accept: ".xlsx",
    hint: "Branch Daily Sales Deposit workbook. Select the branch first when uploading from a company workspace. Days in the file replace those same days.",
  },
  cogs: {
    label: "Restaurant COGS summary",
    accept: ".xlsx",
    hint: "Group Restaurants COGS Summary workbook. Only this company's columns are loaded; months in the file replace those months on record.",
  },
  dukan: {
    label: "Dukan Food monthly sales",
    accept: ".xlsx",
    hint: "DUKAN-TOTAL workbook for the month, saved as .xlsx. Select the branch first. Replaces that month on record.",
  },
  tenancy: {
    label: "Tenancy & occupancy",
    accept: ".xlsx",
    hint: "Monthly occupancy workbook with one sheet per building (unit, tenant, contract start/end, rent in QAR). Units marked EMPTY are treated as vacant.",
  },
  masters: {
    label: "FMCG reference data",
    accept: ".xlsx",
    hint: "Market Audit (salesmen, customers), Stock Report (items, brands), or Daily Sales Report (monthly targets). Updates reference records and replaces that month's targets.",
  },
  balances: {
    label: "FMCG stock & control reports",
    accept: ".xlsx",
    hint: "Daily Stock Report (keep the date in the file name, e.g. 08-11-2026), Consignment, or Ageing workbook. Uploading the same date again replaces that date.",
  },
  group_daily: {
    label: "Group daily sales",
    accept: ".xlsx",
    hint: "Transind Group Daily Sales Report containing daily targets and sales per team and shop. Replaces the days present in the workbook.",
  },
  sales: {
    label: "Monthly sales",
    accept: ".xlsx,.csv",
    hint: "Downloaded Monthly Sales template as Excel or CSV (one QAR sales figure per month). Replaces only the filled months.",
  },
} as const;

export type ReportUploadTypeKey = keyof typeof REPORT_UPLOAD_TYPES;

const FOR_REAL_ESTATE: ReportUploadTypeKey[] = ["pnl", "daily", "units", "tenancy"];
const FOR_FOOD_BEVERAGE: ReportUploadTypeKey[] = ["pnl", "receipts", "cogs"];
const FOR_RETAIL: ReportUploadTypeKey[] = ["pnl", "sales", "dukan"];
const FOR_FMCG: ReportUploadTypeKey[] = ["pnl", "sales", "masters", "balances", "group_daily"];
const FOR_OTHERS: ReportUploadTypeKey[] = ["pnl", "sales"];
const NO_TEMPLATE: ReportUploadTypeKey[] = ["tenancy", "receipts", "cogs", "dukan", "masters", "balances", "group_daily"];

export function allowedTypesForSector(sector: string): ReportUploadTypeKey[] {
  if (sector === SECTOR.realEstate) return FOR_REAL_ESTATE;
  if (sector === SECTOR.foodBeverage) return FOR_FOOD_BEVERAGE;
  if (sector === SECTOR.retail) return FOR_RETAIL;
  if (sector === SECTOR.trading) return FOR_FMCG;
  return FOR_OTHERS;
}

export function UploadReport({
  companyId,
  sector,
  branchId,
  initialType = "pnl",
  showCompanyWorkspaceLink = false,
}: {
  companyId: number;
  sector: string;
  branchId?: number | null;
  initialType?: ReportUploadTypeKey;
  showCompanyWorkspaceLink?: boolean;
}) {
  const allowed = allowedTypesForSector(sector);
  const defaultType = allowed.includes(initialType) ? initialType : allowed[0];

  const [state, act, pending] = useActionState<UploadState, FormData>(uploadReport, {});
  const [type, setType] = useState<ReportUploadTypeKey>(defaultType);
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");

  const hasTemplate = !NO_TEMPLATE.includes(type);
  const templateHref = `/api/companies/${companyId}/template?${new URLSearchParams({
    section: type,
    ...(month && type !== "sales" && { month }),
    ...(/^\d{4}$/.test(year) && { year }),
  })}`;

  const workspaceHref =
    type === "pnl"
      ? `/admin/companies/${companyId}?section=pnl`
      : type === "receipts"
        ? `/admin/companies/${companyId}?section=daily`
        : `/admin/companies/${companyId}`;

  // Submit manually so React does not reset the controlled report type back to the first option after upload.
  return (
    <form
      action={act}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => act(data));
      }}
    >
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="branchId" value={branchId ?? ""} />

      <div className="grid gap-3 lg:grid-cols-[minmax(16rem,20rem)_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor={`report-type-${companyId}`} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            1. Report type
          </Label>
          <NativeSelect
            id={`report-type-${companyId}`}
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value as ReportUploadTypeKey)}
            className="w-full"
          >
            {allowed.map((key) => (
              <option key={key} value={key}>
                {REPORT_UPLOAD_TYPES[key].label}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="rounded-lg border bg-muted/25 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">How this import works: </span>
          {REPORT_UPLOAD_TYPES[type].hint}
        </div>
      </div>

      {hasTemplate && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed bg-muted/20 px-3.5 py-2.5">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-foreground">2. Need a blank Excel template? (Optional)</div>
            <p className="text-xs text-muted-foreground">
              Choose a period to download a pre-formatted blank sheet. Leave Year blank unless your P&amp;L headers omit the year.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {type !== "sales" && (
              <NativeSelect
                aria-label="Template month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="h-8 text-xs"
              >
                <option value="">Last month</option>
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </NativeSelect>
            )}
            <Input
              type="number"
              name="year"
              placeholder="Year"
              title="Template year (also used as fallback year if a P&L file has no year in its column headers)"
              className="h-8 w-24 text-xs"
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
            <Button asChild variant="outline" size="sm">
              <a href={templateHref}>
                <Download className="size-3.5" />
                Download template
              </a>
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {hasTemplate ? "3. Upload completed file" : "2. Upload completed file"}
        </div>
        <div className="flex flex-wrap items-start gap-2.5">
          <FileDropzone
            key={type}
            name="file"
            accept={REPORT_UPLOAD_TYPES[type].accept}
            ariaLabel={`${REPORT_UPLOAD_TYPES[type].label} file`}
            disabled={pending}
            resetToken={state.ok ? state : undefined}
          />
          <Button type="submit" disabled={pending}>
            <Upload className="size-4" />
            {pending ? "Uploading…" : "Upload file"}
          </Button>
        </div>
      </div>

      {state.error && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-danger-soft/45 px-3.5 py-2.5 text-sm text-danger-soft-foreground">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>{state.error}</span>
        </div>
      )}

      {state.ok && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/40 bg-success-soft/45 px-3.5 py-2.5 text-sm text-success-soft-foreground">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
            <span>{state.ok}</span>
          </span>
          {showCompanyWorkspaceLink && (
            <Link href={workspaceHref} className="text-xs font-semibold underline hover:opacity-80">
              Open company workspace →
            </Link>
          )}
        </div>
      )}
    </form>
  );
}
