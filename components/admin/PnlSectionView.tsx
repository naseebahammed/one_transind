import { Fragment } from "react";
import { Download } from "lucide-react";
import { saveCompanyPnlCell } from "@/app/admin/companies/figure-actions";
import { StatusBadge } from "@/components/admin/CompanySectionNav";
import { EditPnlFigure } from "@/components/admin/EditPnlFigure";
import { UploadReport } from "@/components/admin/UploadReport";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";
import { listAccounts } from "@/lib/accounts";
import { MONTHS, type MonthStatus } from "@/lib/company-data";
import { fmt, sum } from "@/lib/format";
import { listCompanySectionYear } from "@/lib/manual-report-records";

export async function PnlSectionView({
  company,
  year,
  statuses,
  branchId,
}: {
  company: { id: number; name: string; sector: string };
  year: number;
  statuses: MonthStatus[];
  branchId: number | null;
}) {
  const [chartAccounts, savedRows] = await Promise.all([
    listAccounts(),
    listCompanySectionYear(company.id, "pnl", year, branchId),
  ]);

  const cellMap = new Map<string, number>();
  for (const row of savedRows) {
    cellMap.set(`${row.main}|${row.line}|${row.month}`, row.value);
  }

  const editorAccounts = chartAccounts.map((account) => ({
    main: account.main,
    sub: account.sub,
    m: MONTHS.map((_, monthIdx) => cellMap.get(`${account.main}|${account.sub}|${monthIdx}`)),
  }));

  const accountsWithFigures = editorAccounts.filter((account) => account.m.some((val) => val !== undefined));
  const groupedAccounts = new Map<string, typeof accountsWithFigures>();
  for (const account of accountsWithFigures) {
    groupedAccounts.set(account.main, [...(groupedAccounts.get(account.main) ?? []), account]);
  }

  const monthNetTotals = MONTHS.map((_, monthIdx) =>
    sum(accountsWithFigures.map((account) => account.m[monthIdx] ?? 0)),
  );
  const yearNetTotal = sum(monthNetTotals);
  const gridId = `company-pnl-${company.id}-${year}-${branchId ?? "all"}`;

  return (
    <div className="space-y-4">
      <Card className="gap-3 py-4">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm">Upload or edit {year} P&amp;L statement</CardTitle>
              <CardDescription>
                Upload an Excel or CSV P&amp;L workbook, download a blank monthly template, or click any cell below to adjust a QAR figure.
              </CardDescription>
            </div>
            <EditPnlFigure
              gridId={gridId}
              year={year}
              months={MONTHS}
              accounts={editorAccounts}
              onSave={saveCompanyPnlCell.bind(null, year, company.id, branchId)}
            />
          </div>
        </CardHeader>
        <CardContent>
          <UploadReport companyId={company.id} sector={company.sector} branchId={branchId} initialType="pnl" />
        </CardContent>
      </Card>

      {accountsWithFigures.length > 0 ? (
        <Card flush>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold">
                {year} Profit &amp; Loss figures (QAR)
              </h3>
              <p className="text-xs text-muted-foreground">
                Revenue is positive and costs are negative. Click any monthly amount to edit it directly.
              </p>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="admin-sticky-col min-w-56">Account</TableHead>
                {MONTHS.map((monthName, monthIdx) => (
                  <TableHead key={monthName} className="min-w-24 text-right">
                    <div>{monthName}</div>
                    <div className="mt-0.5">
                      <a
                        href={`/api/companies/${company.id}/template?section=pnl&year=${year}&month=${monthIdx}`}
                        title={`Download ${monthName} ${year} P&L template`}
                        className="inline-flex items-center gap-0.5 text-[10px] font-normal text-primary hover:underline"
                      >
                        <Download className="size-2.5" />
                        Template
                      </a>
                    </div>
                  </TableHead>
                ))}
                <TableHead className="min-w-28 text-right">Total</TableHead>
              </TableRow>
              <TableRow className="bg-card hover:bg-card">
                <TableHead className="admin-sticky-col bg-card font-medium text-foreground">Status</TableHead>
                {statuses.map((status, monthIdx) => (
                  <TableCell key={monthIdx} className="text-right">
                    <StatusBadge status={status} />
                  </TableCell>
                ))}
                <TableCell />
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...groupedAccounts].map(([mainAccount, rows]) => {
                const groupMonthTotals = MONTHS.map((_, monthIdx) =>
                  sum(rows.map((row) => row.m[monthIdx] ?? 0)),
                );
                const groupYearTotal = sum(groupMonthTotals);

                return (
                  <Fragment key={mainAccount}>
                    <TableRow className="bg-muted/45 font-semibold hover:bg-muted/45">
                      <TableCell className="admin-sticky-col bg-muted font-semibold">{mainAccount}</TableCell>
                      {groupMonthTotals.map((totalVal, monthIdx) => (
                        <TableCell
                          key={monthIdx}
                          className={`text-right tabular-nums ${totalVal < 0 ? "text-destructive" : ""}`}
                        >
                          {statuses[monthIdx] === "Submitted" || totalVal !== 0 ? fmt(totalVal) : "—"}
                        </TableCell>
                      ))}
                      <TableCell className={`text-right tabular-nums ${groupYearTotal < 0 ? "text-destructive" : ""}`}>
                        {fmt(groupYearTotal)}
                      </TableCell>
                    </TableRow>

                    {rows.map((row) => {
                      const rowTotal = sum(row.m.map((val) => val ?? 0));
                      return (
                        <TableRow key={`${row.main}|${row.sub}`}>
                          <TableCell className="admin-sticky-col pl-6">{row.sub}</TableCell>
                          {row.m.map((val, monthIdx) => (
                            <TableCell
                              key={monthIdx}
                              className={`text-right tabular-nums ${val !== undefined && val < 0 ? "text-destructive" : ""}`}
                            >
                              <button
                                type="button"
                                data-edit-grid={gridId}
                                data-main={row.main}
                                data-sub={row.sub}
                                data-month={monthIdx}
                                title={`Click to edit ${row.sub} (${MONTHS[monthIdx]} ${year})`}
                                className="inline-flex min-w-14 justify-end rounded-sm px-1.5 py-0.5 tabular-nums transition-colors hover:bg-info-soft hover:text-info-soft-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                              >
                                {val === undefined ? <span className="text-muted-foreground/35">—</span> : fmt(val)}
                              </button>
                            </TableCell>
                          ))}
                          <TableCell className={`text-right font-medium tabular-nums ${rowTotal < 0 ? "text-destructive" : ""}`}>
                            {fmt(rowTotal)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </Fragment>
                );
              })}

              <TableRow className="bg-muted/60 font-semibold">
                <TableCell className="admin-sticky-col bg-muted font-semibold">Net profit / (loss)</TableCell>
                {monthNetTotals.map((netVal, monthIdx) => (
                  <TableCell
                    key={monthIdx}
                    className={`text-right tabular-nums ${netVal < 0 ? "text-destructive" : ""}`}
                  >
                    {statuses[monthIdx] === "Submitted" ? fmt(netVal) : "—"}
                  </TableCell>
                ))}
                <TableCell className={`text-right tabular-nums ${yearNetTotal < 0 ? "text-destructive" : ""}`}>
                  {fmt(yearNetTotal)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      ) : (
        <Card flush>
          <div className="border-b px-4 py-3">
            <h3 className="text-sm font-semibold">Monthly templates &amp; submission status ({year})</h3>
            <p className="text-xs text-muted-foreground">
              No P&amp;L figures have been submitted for {year} yet. Download a template below, upload a workbook above, or click &ldquo;Edit data&rdquo; to enter figures manually.
            </p>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Blank template</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {MONTHS.map((name, monthIdx) => (
                <TableRow key={name}>
                  <TableCell className="font-medium">
                    {name} {year}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={statuses[monthIdx]} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild variant="outline" size="sm">
                      <a href={`/api/companies/${company.id}/template?section=pnl&year=${year}&month=${monthIdx}`}>
                        <Download className="size-3.5" />
                        Download
                      </a>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
