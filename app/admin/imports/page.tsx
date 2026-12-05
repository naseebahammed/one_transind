import Link from "next/link";
import { Page } from "@/components/admin/Page";
import { ImportCenter } from "@/components/admin/ImportCenter";
import { Button } from "@/components/admin/ui/button";
import { listCompanies } from "@/lib/companies";
import { listSectors } from "@/lib/sectors";

type Search = Promise<{ company?: string; type?: string; tab?: string }>;

export default function ImportsPage({ searchParams }: { searchParams: Search }) {
  return (
    <Page
      title="Upload files"
      description="Upload Excel and CSV workbooks for companies, finance, retail, logistics, and HR in one place."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm"><Link href="/admin/data-status">Submission tracker</Link></Button>
          <Button asChild variant="outline" size="sm"><Link href="/admin/manual-entry">Enter data manually</Link></Button>
          <Button asChild variant="outline" size="sm"><Link href="/admin/activity">Upload &amp; sync history</Link></Button>
        </div>
      }
    >
      <Body searchParams={searchParams} />
    </Page>
  );
}

async function Body({ searchParams }: { searchParams: Search }) {
  const [params, companies, sectors] = await Promise.all([searchParams, listCompanies(), listSectors()]);
  const sectorMap = new Map(sectors);
  const active = companies
    .filter((c) => c.active && !c.hidden)
    .map((c) => ({
      id: c.id,
      name: c.name,
      sector: c.sector,
      sectorName: sectorMap.get(c.sector) ?? c.sector,
    }))
    .sort((a, b) => a.sectorName.localeCompare(b.sectorName) || a.name.localeCompare(b.name));

  return (
    <ImportCenter
      companies={active}
      initialCompanyId={params.company}
      initialReportType={params.type}
      initialTab={params.tab}
    />
  );
}
