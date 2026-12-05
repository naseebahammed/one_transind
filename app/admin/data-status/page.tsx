import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Page } from "@/components/admin/Page";
import { PrintButton } from "@/components/admin/PrintButton";
import { SaveButton } from "@/components/admin/SaveButton";
import { SubmissionTrackerView } from "@/components/admin/SubmissionTrackerView";
import { Button } from "@/components/admin/ui/button";
import { listCompanies } from "@/lib/companies";
import { listAllFilledMonths } from "@/lib/company-figures";
import { listSectors } from "@/lib/sectors";
import { buildSubmissionTrackerModel } from "@/lib/submission-tracker";
import { listUploadMonths } from "@/lib/upload-months";
import { refreshAndWarmSalesCache } from "./actions";

type Search = Promise<{ year?: string }>;

export default function DataStatus({ searchParams }: { searchParams: Search }) {
  return (
    <Page
      title="Submission tracker"
      description="Track which monthly reports each active company must provide, copy follow-up reminders, or export to Excel."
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
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/imports">Upload files</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/manual-entry">Enter data manually</Link>
          </Button>
          <PrintButton />
        </div>
      }
    >
      <Matrix searchParams={searchParams} />
    </Page>
  );
}

async function Matrix({ searchParams }: { searchParams: Search }) {
  const today = new Date();
  const thisYear = today.getFullYear();
  const years = [thisYear - 2, thisYear - 1, thisYear];
  const rawYear = Number((await searchParams).year);
  const year = years.includes(rawYear) ? rawYear : thisYear;

  const [allCompanies, sectors, filledFor, uploadsFor] = await Promise.all([
    listCompanies(),
    listSectors(),
    listAllFilledMonths(year),
    listUploadMonths(year),
  ]);

  const sectorMap = new Map(sectors);
  const activeCompanies = allCompanies
    .filter((company) => company.active && !company.hidden)
    .map((company) => ({
      id: company.id,
      name: company.name,
      sector: company.sector,
      sectorLabel: sectorMap.get(company.sector) ?? company.sector,
      propertyType: company.property_type ?? "",
    }));

  const model = buildSubmissionTrackerModel({
    companies: activeCompanies,
    year,
    today,
    filledFor,
    uploadsFor,
  });

  return <SubmissionTrackerView model={model} years={years} sectors={sectors} />;
}
