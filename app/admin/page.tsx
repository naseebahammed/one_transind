import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  PenLine,
  RefreshCw,
  Upload,
  Users,
} from "lucide-react";
import { refreshAndWarmSalesCache } from "@/app/admin/data-status/actions";
import { Page } from "@/components/admin/Page";
import { SaveButton } from "@/components/admin/SaveButton";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";
import { listCompanies } from "@/lib/companies";
import { formatImportSectionLabel, monthStatuses, type FigureSection } from "@/lib/company-data";
import { listAllFilledMonths, listImports } from "@/lib/company-figures";
import { listLog } from "@/lib/db";
import { listSourceNames } from "@/lib/employee-records";
import { listSectors } from "@/lib/sectors";
import { adminEmails } from "@/lib/server-config";
import { listUploadMonths, UPLOADS } from "@/lib/upload-months";
import { link } from "@/lib/url";
import { listUsers } from "@/lib/users";

type MissingItem = {
  label: string;
  detail: string;
  state: "part" | "none";
  href: string;
};

const MONTHLY_SECTIONS: readonly [FigureSection | "pnl", string][] = [
  ["pnl", "P&L"],
  ["budget", "Budget"],
  ["people", "People"],
  ["expenses", "Expenses"],
];

const QUICK_TASKS = [
  {
    href: "/admin/imports",
    title: "Upload files",
    description: "Import Excel or CSV workbooks for P&L, daily sales, POS, bank positions, or HR.",
    icon: Upload,
    tone: "bg-info-soft text-info-soft-foreground",
  },
  {
    href: "/admin/manual-entry",
    title: "Enter data manually",
    description: "Add or fix single monthly figures, budgets, occupancy, or targets without a file.",
    icon: PenLine,
    tone: "bg-success-soft text-success-soft-foreground",
  },
  {
    href: "/admin/data-status",
    title: "Submission tracker",
    description: "See a company-by-company checklist of completed and missing monthly reports.",
    icon: ClipboardCheck,
    tone: "bg-warning-soft text-warning-soft-foreground",
  },
  {
    href: "/admin/finance",
    title: "Group finance review",
    description: "Inspect full P&L statements, monthly revenue, and expenses across companies.",
    icon: BarChart3,
    tone: "bg-neutral-soft text-neutral-soft-foreground",
  },
] as const;

export default function AdminHome() {
  return (
    <Page
      title="Admin home"
      description="Overview of monthly company submissions, recent imports, and quick actions."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <form action={refreshAndWarmSalesCache}>
            <SaveButton
              variant="outline"
              size="sm"
              pendingLabel="Refreshing…"
              savedLabel="ERP sales refreshed"
              title="Reload the latest ERP invoices and credit notes into dashboard caches"
            >
              <RefreshCw className="size-3.5" />
              Refresh ERP sales
            </SaveButton>
          </form>
          <Button asChild size="sm">
            <Link href="/admin/imports">
              <Upload className="size-3.5" />
              Upload files
            </Link>
          </Button>
        </div>
      }
    >
      <Overview />
    </Page>
  );
}

async function Overview() {
  const today = new Date();
  const currentYear = today.getFullYear();

  const [allCompanies, sectors, filledFor, uploadsFor, imports, logs, sourceNames, users, admins] = await Promise.all([
    listCompanies(),
    listSectors(),
    listAllFilledMonths(currentYear),
    listUploadMonths(currentYear),
    listImports(),
    listLog(),
    listSourceNames(),
    listUsers(),
    adminEmails(),
  ]);

  const sectorNames = new Map(sectors);
  const activeCompanies = allCompanies.filter((company) => company.active && !company.hidden);
  const inactiveCount = allCompanies.filter((company) => !company.active).length;

  const companyProgress = activeCompanies.map((company) => {
    const filled = filledFor(company.id);
    const missingItems: MissingItem[] = [];
    let requiredCount = 0;
    let completedCount = 0;

    // 1. Mandatory profile classification
    requiredCount += 1;
    if (company.property_type) {
      completedCount += 1;
    } else {
      missingItems.push({
        label: "Property type",
        detail: "Property type blank",
        state: "none",
        href: link(`/admin/companies/${company.id}`, { section: "profile" }),
      });
    }

    // 2. Core monthly sections
    for (const [sectionKey, sectionLabel] of MONTHLY_SECTIONS) {
      const statuses = monthStatuses(sectionKey, currentYear, filled[sectionKey], today);
      const dueCount = statuses.filter((status) => status !== "Not due").length;
      if (dueCount === 0) continue;
      requiredCount += 1;
      const doneCount = statuses.filter((status) => status === "Submitted").length;
      if (doneCount === dueCount) {
        completedCount += 1;
      } else {
        missingItems.push({
          label: sectionLabel,
          detail: doneCount > 0 ? `${sectionLabel} (${doneCount}/${dueCount})` : `${sectionLabel} missing`,
          state: doneCount > 0 ? "part" : "none",
          href: link(`/admin/companies/${company.id}`, { section: sectionKey, year: String(currentYear) }),
        });
      }
    }

    // 3. Specialized workbooks this company submits
    for (const [uploadKey, uploadLabel] of UPLOADS) {
      const uploadedMonths = uploadsFor(company.id, uploadKey);
      if (!uploadedMonths) continue;
      const statuses = monthStatuses("pnl", currentYear, uploadedMonths, today);
      const dueCount = statuses.filter((status) => status !== "Not due").length;
      if (dueCount === 0) continue;
      requiredCount += 1;
      const doneCount = statuses.filter((status) => status === "Submitted").length;
      if (doneCount === dueCount) {
        completedCount += 1;
      } else {
        missingItems.push({
          label: uploadLabel,
          detail: doneCount > 0 ? `${uploadLabel} (${doneCount}/${dueCount})` : `${uploadLabel} missing`,
          state: doneCount > 0 ? "part" : "none",
          href:
            uploadKey === "receipts"
              ? link(`/admin/companies/${company.id}`, { section: "daily", year: String(currentYear) })
              : link("/admin/imports", { company: String(company.id), type: uploadKey }),
        });
      }
    }

    return {
      company,
      sectorLabel: sectorNames.get(company.sector) ?? company.sector,
      requiredCount,
      completedCount,
      missingItems,
    };
  });

  const completeCompaniesCount = companyProgress.filter((item) => item.missingItems.length === 0).length;
  const incompleteCompanies = companyProgress
    .filter((item) => item.missingItems.length > 0)
    .sort((a, b) => b.missingItems.length - a.missingItems.length || a.company.name.localeCompare(b.company.name));

  const loadedImportsCount = imports.filter((item) => item.status === "loaded").length;
  const rejectedImportsCount = imports.length - loadedImportsCount;

  const mailLogs = logs.filter((entry) => entry.job.toLowerCase().startsWith("mail import"));
  const failedMailCount = mailLogs.filter((entry) => !entry.ok).length;
  const mailImportsCount = imports.filter((item) => item.source !== "upload").length;

  const lastCacheSync = logs.find((entry) => entry.job.startsWith("Warmed sales"));

  const unlinkedDepartments = sourceNames.filter((entry) => entry.departmentId === null);
  const unlinkedEmployeesCount = unlinkedDepartments.reduce((total, entry) => total + entry.people, 0);
  const authorizedPeopleCount = admins.length + users.length;

  return (
    <div className="space-y-6">
      {/* 1. Health summary strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/admin/data-status" className="group block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <Card compact className="h-full transition-colors group-hover:border-primary/45">
            <CardContent>
              <div className="text-xs text-muted-foreground">Monthly submissions ({currentYear})</div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums">
                  {completeCompaniesCount} / {activeCompanies.length}
                </span>
                <span className="text-xs text-muted-foreground">companies complete</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {activeCompanies.length === 0
                  ? "No active companies yet"
                  : incompleteCompanies.length === 0
                    ? "Every active company is up to date"
                    : `${incompleteCompanies.length} ${incompleteCompanies.length === 1 ? "company needs" : "companies need"} data`}
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/admin/activity" className="group block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <Card compact className="h-full transition-colors group-hover:border-primary/45">
            <CardContent>
              <div className="text-xs text-muted-foreground">Recent file uploads</div>
              <div className="mt-0.5 text-2xl font-semibold tabular-nums">
                {rejectedImportsCount > 0 ? (
                  <span className="text-destructive">{rejectedImportsCount} rejected</span>
                ) : (
                  <span className="text-success">{loadedImportsCount} loaded</span>
                )}
              </div>
              <div className="mt-1 truncate text-xs text-muted-foreground">
                {rejectedImportsCount > 0
                  ? `${loadedImportsCount} loaded · click to inspect errors`
                  : imports[0]
                    ? `Latest: ${imports[0].created}`
                    : "No workbooks uploaded yet"}
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/admin/mail-import" className="group block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <Card compact className="h-full transition-colors group-hover:border-primary/45">
            <CardContent>
              <div className="text-xs text-muted-foreground">Email reports inbox</div>
              <div className="mt-0.5 text-2xl font-semibold tabular-nums">
                {failedMailCount > 0 ? (
                  <span className="text-destructive">{failedMailCount} failed</span>
                ) : (
                  <span>{mailImportsCount} imported</span>
                )}
              </div>
              <div className="mt-1 truncate text-xs text-muted-foreground">
                {mailLogs[0] ? `Last check: ${mailLogs[0].t}` : "Open inbox to check emailed files"}
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/admin/activity" className="group block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <Card compact className="h-full transition-colors group-hover:border-primary/45">
            <CardContent>
              <div className="text-xs text-muted-foreground">ERP sales sync</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums">
                {lastCacheSync ? lastCacheSync.t : "Not synced yet"}
              </div>
              <div className="mt-1 truncate text-xs text-muted-foreground">
                {lastCacheSync
                  ? lastCacheSync.ok
                    ? "Latest ERP refresh succeeded"
                    : "Last refresh reported warnings"
                  : "Use 'Refresh ERP sales' above"}
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* 2. Guided task launcher */}
      <section aria-labelledby="common-tasks-heading" className="space-y-3">
        <h2 id="common-tasks-heading" className="text-sm font-semibold text-muted-foreground">
          Common tasks
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_TASKS.map(({ href, title, description, icon: Icon, tone }) => (
            <Link
              key={href}
              href={href}
              className="group block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Card compact className="h-full transition-colors group-hover:border-primary/50 group-hover:bg-muted/25">
                <CardContent className="flex h-full flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex size-8 items-center justify-center rounded-lg ${tone}`}>
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-foreground">{title}</div>
                    <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. Unmapped HR warning banner (only shown when action is needed) */}
      {unlinkedDepartments.length > 0 && (
        <Card compact className="flex-row flex-wrap items-center justify-between gap-3 border-warning/40 bg-warning-soft/35 px-4">
          <div className="flex items-center gap-2.5 text-sm">
            <AlertCircle className="size-4 shrink-0 text-warning" aria-hidden="true" />
            <span>
              <strong>{unlinkedDepartments.length}</strong> HR department{" "}
              {unlinkedDepartments.length === 1 ? "name" : "names"} ({unlinkedEmployeesCount} staff) in uploaded HR
              lists {unlinkedDepartments.length === 1 ? "is" : "are"} not linked to a company yet.
            </span>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/employees">Map HR departments</Link>
          </Button>
        </Card>
      )}

      {/* 4. Action checklist & recent activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card flush className="lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold">Companies needing data ({currentYear})</h2>
              <Badge variant={incompleteCompanies.length > 0 ? "warning" : "success"}>
                {incompleteCompanies.length}
              </Badge>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/data-status">Open submission tracker</Link>
            </Button>
          </div>

          {incompleteCompanies.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
              <CheckCircle2 className="size-8 text-success" aria-hidden="true" />
              <div className="font-medium">All active companies are complete for {currentYear}</div>
              <p className="max-w-md text-xs text-muted-foreground">
                Every due monthly P&amp;L, budget, people, and expense report on record has been submitted.
              </p>
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Company</TableHead>
                    <TableHead>Missing or partial items</TableHead>
                    <TableHead className="text-right">Done</TableHead>
                    <TableHead className="w-28 text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {incompleteCompanies.slice(0, 8).map(({ company, sectorLabel, completedCount, requiredCount, missingItems }) => {
                    const visibleMissing = missingItems.slice(0, 3);
                    const remainingCount = missingItems.length - visibleMissing.length;
                    return (
                      <TableRow key={company.id}>
                        <TableCell>
                          <Link href={`/admin/companies/${company.id}`} className="font-medium hover:text-primary hover:underline">
                            {company.name}
                          </Link>
                          <div className="text-xs text-muted-foreground">{sectorLabel}</div>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="flex flex-wrap gap-1.5">
                            {visibleMissing.map((item) => (
                              <Link key={item.detail} href={item.href}>
                                <Badge variant={item.state === "none" ? "danger" : "warning"}>{item.detail}</Badge>
                              </Link>
                            ))}
                            {remainingCount > 0 && <Badge variant="neutral">+{remainingCount} more</Badge>}
                          </div>
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                          {completedCount}/{requiredCount}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild variant="outline" size="sm">
                            <Link href={missingItems[0].href}>Add next</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              {incompleteCompanies.length > 8 && (
                <div className="border-t px-4 py-2.5 text-xs text-muted-foreground">
                  Showing 8 of {incompleteCompanies.length} companies with pending reports.{" "}
                  <Link href="/admin/data-status" className="font-medium text-primary hover:underline">
                    View all in Submission tracker
                  </Link>
                </div>
              )}
            </>
          )}
        </Card>

        <div className="space-y-6">
          <Card flush>
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <h2 className="text-base font-semibold">Recent uploads</h2>
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/activity">All history</Link>
              </Button>
            </div>
            {imports.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">No files uploaded yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {imports.slice(0, 5).map((entry) => (
                  <li key={entry.id} className="space-y-1 px-4 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{entry.company}</span>
                      <Badge variant={entry.status === "loaded" ? "success" : "danger"}>
                        {entry.status === "loaded" ? "Loaded" : "Rejected"}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate" title={entry.file_name}>
                        {formatImportSectionLabel(entry.section)} · {entry.file_name}
                      </span>
                      <span className="shrink-0 font-mono">{entry.created.slice(5)}</span>
                    </div>
                    {entry.error && (
                      <p className="line-clamp-2 rounded bg-danger-soft/50 px-2 py-1 text-xs text-danger-soft-foreground">
                        {entry.error}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card compact>
            <CardHeader className="pb-1">
              <CardTitle className="text-sm">Directory &amp; setup</CardTitle>
              <CardDescription className="text-xs">Manage companies, access, and mapping rules.</CardDescription>
            </CardHeader>
            <CardContent className="divide-y text-sm">
              <Link href="/admin/companies" className="flex items-center justify-between gap-2 py-2 hover:text-primary">
                <span className="flex items-center gap-2 font-medium">
                  <Building2 className="size-4 text-muted-foreground" />
                  Companies
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {activeCompanies.length} active{inactiveCount > 0 ? ` · ${inactiveCount} inactive` : ""}
                </span>
              </Link>
              <Link href="/admin/users" className="flex items-center justify-between gap-2 py-2 hover:text-primary">
                <span className="flex items-center gap-2 font-medium">
                  <Users className="size-4 text-muted-foreground" />
                  Users &amp; permissions
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">{authorizedPeopleCount} people</span>
              </Link>
              <Link href="/admin/employees" className="flex items-center justify-between gap-2 py-2 hover:text-primary">
                <span className="flex items-center gap-2 font-medium">
                  <Briefcase className="size-4 text-muted-foreground" />
                  HR &amp; staff setup
                </span>
                <span className="text-xs text-muted-foreground">
                  {unlinkedDepartments.length > 0 ? `${unlinkedDepartments.length} unmapped` : "All mapped"}
                </span>
              </Link>
              <Link href="/admin/accounts" className="flex items-center justify-between gap-2 pt-2 hover:text-primary">
                <span className="flex items-center gap-2 font-medium">
                  <BookOpen className="size-4 text-muted-foreground" />
                  Chart of accounts
                </span>
                <span className="text-xs text-muted-foreground">P&amp;L structure</span>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
