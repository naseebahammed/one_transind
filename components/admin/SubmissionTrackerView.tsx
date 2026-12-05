"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Download, FileSpreadsheet, Loader2, MessageSquareText, Minus, X } from "lucide-react";
import { exportSubmissionTrackerAction } from "@/app/admin/data-status/actions";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";
import { NativeSelect } from "@/components/admin/ui/native-select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";
import { cn } from "@/lib/cn";
import {
  compactMonthList,
  formatCompanyFollowUp,
  formatFollowUpSummary,
  type TrackerCell,
  type TrackerColumn,
  type TrackerModel,
} from "@/lib/submission-tracker";
import { link } from "@/lib/url";

type StatusFilter = "all" | "pending" | "complete";

const CELL_STYLE = {
  ok: "text-success",
  part: "text-warning",
  none: "text-destructive",
  na: "text-muted-foreground",
} as const;

function buildCellTooltip(companyName: string, column: TrackerColumn, cell: TrackerCell): string {
  if (cell.state === "ok") return `${companyName} — ${column.label}: Complete`;
  if (cell.state === "na") return `${companyName} — ${column.label}: Not required`;
  if (column.key === "type") return `${companyName} — ${column.label}: Missing on company profile`;
  const missingRange = compactMonthList(cell.missingMonths);
  if (cell.state === "none") {
    return missingRange
      ? `${companyName} — ${column.label}: Missing (${missingRange})`
      : `${companyName} — ${column.label}: Missing`;
  }
  return `${companyName} — ${column.label}: ${cell.doneCount}/${cell.dueCount} submitted · Missing: ${missingRange}`;
}

function downloadBase64Xlsx(fileName: string, base64: string) {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function SubmissionTrackerView({
  model,
  years,
  sectors,
}: {
  model: TrackerModel;
  years: number[];
  sectors: [string, string][];
}) {
  const [sectorFilter, setSectorFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedCompanyId, setCopiedCompanyId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const sectorFilteredRows = model.rows.filter(
    (row) => !sectorFilter || row.company.sector === sectorFilter,
  );

  const completeCount = sectorFilteredRows.filter((row) => row.completedCount === row.requiredCount).length;
  const pendingCount = sectorFilteredRows.length - completeCount;

  const shownRows = sectorFilteredRows.filter((row) => {
    if (statusFilter === "pending") return row.completedCount < row.requiredCount;
    if (statusFilter === "complete") return row.completedCount === row.requiredCount;
    return true;
  });

  const selectedSectorLabel = sectorFilter
    ? sectors.find(([key]) => key === sectorFilter)?.[1]
    : undefined;

  const followUpText = formatFollowUpSummary({
    year: model.year,
    asOfDate: model.asOfDate,
    columns: model.columns,
    rows: sectorFilteredRows,
    sectorFilterLabel: selectedSectorLabel,
  });

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(followUpText);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      setPreviewOpen(true);
    }
  };

  const handleCopyCompany = async (companyId: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCompanyId(companyId);
      window.setTimeout(() => {
        setCopiedCompanyId((current) => (current === companyId ? null : current));
      }, 2200);
    } catch {
      setPreviewOpen(true);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const result = await exportSubmissionTrackerAction(model.year, sectorFilter);
      if ("error" in result) {
        setExportError(result.error);
        return;
      }
      downloadBase64Xlsx(result.fileName, result.base64);
      setExported(true);
      window.setTimeout(() => setExported(false), 2500);
    } catch {
      setExportError("Could not generate Excel export. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="gap-3 px-4 py-3 text-sm shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Year</span>
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
              {years.map((yr) => (
                <Link
                  key={yr}
                  href={link("/admin/data-status", { year: String(yr) })}
                  aria-current={yr === model.year ? "page" : undefined}
                  className={cn(
                    "inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    yr === model.year
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {yr}
                </Link>
              ))}
            </div>
          </div>

          <NativeSelect
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            aria-label="Filter by sector"
            className="h-8 min-w-44 bg-card text-xs"
          >
            <option value="">All business sectors</option>
            {sectors.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </NativeSelect>

          <div role="group" aria-label="Filter by completion status" className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
            {(
              [
                ["all", `All (${sectorFilteredRows.length})`],
                ["pending", `Missing items (${pendingCount})`],
                ["complete", `Complete (${completeCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
                className={cn(
                  "inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  statusFilter === key
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2 print:hidden">
            <Button
              type="button"
              size="sm"
              variant={previewOpen ? "secondary" : "outline"}
              onClick={() => setPreviewOpen((open) => !open)}
              aria-expanded={previewOpen}
            >
              <MessageSquareText className="size-3.5" />
              {previewOpen ? "Hide follow-up list" : "Chase missing"}
              {pendingCount > 0 && <Badge variant="warning">{pendingCount}</Badge>}
            </Button>

            <Button type="button" size="sm" variant="outline" onClick={() => void handleCopySummary()}>
              {copiedSummary ? (
                <>
                  <Check className="size-3.5 text-success" />
                  Copied list
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  Copy follow-up list
                </>
              )}
            </Button>

            <Button type="button" size="sm" variant="default" disabled={exporting} onClick={() => void handleExportExcel()}>
              {exporting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Exporting…
                </>
              ) : exported ? (
                <>
                  <Check className="size-3.5" />
                  Downloaded .xlsx
                </>
              ) : (
                <>
                  <FileSpreadsheet className="size-3.5" />
                  Export Excel (.xlsx)
                </>
              )}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
          <span>
            Click any cell to open that report, or hover partial/missing cells to see the exact missing months.
          </span>
          <span className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1">
              <Check className="size-3.5 text-success" />
              Complete
            </span>
            <span className="flex items-center gap-1">
              <span className="font-medium text-warning">n/m</span>
              Some months
            </span>
            <span className="flex items-center gap-1">
              <X className="size-3.5 text-destructive" />
              Missing
            </span>
            <span className="flex items-center gap-1">
              <Minus className="size-3.5" />
              Not required
            </span>
          </span>
        </div>

        {exportError && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {exportError}
          </p>
        )}
      </Card>

      {previewOpen && (
        <Card className="gap-3 border-primary/30 bg-card p-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">
                Ready-to-send follow-up checklist ({model.year}
                {selectedSectorLabel ? ` · ${selectedSectorLabel}` : ""})
              </h2>
              <p className="text-xs text-muted-foreground">
                Paste directly into Outlook, Microsoft Teams, or WhatsApp to request missing monthly reports from subsidiary teams.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" onClick={() => void handleCopySummary()}>
                {copiedSummary ? (
                  <>
                    <Check className="size-3.5" />
                    Copied to clipboard
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" />
                    Copy full message
                  </>
                )}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={exporting} onClick={() => void handleExportExcel()}>
                <Download className="size-3.5" />
                Download .xlsx
              </Button>
            </div>
          </div>
          <pre className="max-h-72 overflow-y-auto rounded-lg border bg-muted/35 p-3.5 font-sans text-xs leading-relaxed whitespace-pre-wrap text-foreground">
            {followUpText}
          </pre>
        </Card>
      )}

      <Card flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="admin-sticky-col min-w-52">Company</TableHead>
              {model.columns.map((col) => (
                <TableHead key={col.key} className="text-center">
                  {col.label}
                </TableHead>
              ))}
              <TableHead className="text-right">Complete</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shownRows.map((row) => {
              const isRowComplete = row.completedCount === row.requiredCount;
              const companyReminder = formatCompanyFollowUp(model.year, model.columns, row);
              const isCompanyCopied = copiedCompanyId === row.company.id;

              return (
                <TableRow key={row.company.id}>
                  <TableCell className="admin-sticky-col">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <Link
                          href={`/admin/companies/${row.company.id}`}
                          className="font-medium hover:text-primary hover:underline"
                        >
                          {row.company.name}
                        </Link>
                        <div className="text-[11px] text-muted-foreground">{row.company.sectorLabel}</div>
                      </div>
                      {!isRowComplete && (
                        <button
                          type="button"
                          onClick={() => void handleCopyCompany(row.company.id, companyReminder)}
                          title={`Copy missing items reminder for ${row.company.name}`}
                          aria-label={`Copy missing items reminder for ${row.company.name}`}
                          className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none print:hidden"
                        >
                          {isCompanyCopied ? (
                            <Check className="size-3.5 text-success" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </TableCell>

                  {row.cells.map((cell, colIdx) => {
                    const col = model.columns[colIdx];
                    const cellHref = col.uploadType
                      ? link("/admin/imports", { company: String(row.company.id), type: col.uploadType })
                      : link(`/admin/companies/${row.company.id}`, {
                          section: col.section,
                          year: col.section === "profile" ? undefined : String(model.year),
                        });
                    const tooltip = buildCellTooltip(row.company.name, col, cell);

                    return (
                      <TableCell key={col.key} className="text-center">
                        <Link
                          href={cellHref}
                          title={tooltip}
                          aria-label={tooltip}
                          className={`inline-flex items-center justify-center rounded-sm px-1 py-0.5 transition-colors hover:bg-muted ${CELL_STYLE[cell.state]}`}
                        >
                          {cell.state === "ok" ? (
                            <Check className="size-4" />
                          ) : cell.state === "none" ? (
                            <X className="size-4" />
                          ) : cell.state === "na" ? (
                            <Minus className="size-4" />
                          ) : (
                            <span className="text-xs font-medium tabular-nums">{cell.text}</span>
                          )}
                        </Link>
                      </TableCell>
                    );
                  })}

                  <TableCell
                    className={cn(
                      "text-right tabular-nums",
                      isRowComplete ? "font-medium text-success" : "text-muted-foreground",
                    )}
                  >
                    {row.completedCount}/{row.requiredCount}
                  </TableCell>
                </TableRow>
              );
            })}

            {shownRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={model.columns.length + 2} className="h-24 text-center text-muted-foreground">
                  {model.rows.length > 0
                    ? "No companies match the selected filters."
                    : "No active companies yet."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>

          {shownRows.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell className="admin-sticky-col font-medium">Companies complete</TableCell>
                {model.columns.map((col, colIdx) => {
                  const needed = shownRows.filter((r) => r.cells[colIdx].state !== "na");
                  return (
                    <TableCell key={col.key} className="text-center text-xs tabular-nums">
                      {needed.length
                        ? `${needed.filter((r) => r.cells[colIdx].state === "ok").length}/${needed.length}`
                        : "—"}
                    </TableCell>
                  );
                })}
                <TableCell className="text-right text-xs font-semibold tabular-nums">
                  {shownRows.filter((r) => r.completedCount === r.requiredCount).length}/{shownRows.length}
                </TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </Card>
    </div>
  );
}
