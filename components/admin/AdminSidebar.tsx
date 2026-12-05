"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  Layers,
  Mail,
  PenLine,
  Search,
  Settings2,
  Upload,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/admin/ui/sidebar";

type SidebarCompany = { id: number; name: string; sector: string };

export type AdminSidebarUser = {
  name: string;
  email: string;
  initials: string;
  showEmail: boolean;
};

type NavItem = {
  href: string;
  title: string;
  icon: LucideIcon;
  exact?: boolean;
  activeCheck?: (path: string) => boolean;
  keywords?: string;
};

type SubNavItem = {
  href: string;
  title: string;
  keywords?: string;
};

const OVERVIEW_GROUP: { label: string; items: NavItem[] } = {
  label: "Overview",
  items: [
    { href: "/admin", title: "Admin home", icon: LayoutDashboard, exact: true, keywords: "dashboard overview home summary" },
    { href: "/admin/data-status", title: "Submission tracker", icon: ClipboardCheck, keywords: "data status missing checklist monthly progress" },
  ],
};

const DATA_GROUP: { label: string; items: NavItem[] } = {
  label: "Data & imports",
  items: [
    { href: "/admin/imports", title: "Upload files", icon: Upload, keywords: "import center excel csv workbook upload" },
    { href: "/admin/manual-entry", title: "Enter data manually", icon: PenLine, keywords: "manual data entry figures form edit" },
    { href: "/admin/mail-import", title: "Email reports inbox", icon: Mail, keywords: "mail import mailbox attachments outlook" },
    { href: "/admin/activity", title: "Upload & sync history", icon: Activity, keywords: "activity log audit rejected errors jobs" },
  ],
};

const COMPANIES_GROUP: { label: string; items: NavItem[] } = {
  label: "Companies & finance",
  items: [
    {
      href: "/admin/companies",
      title: "Companies",
      icon: Building2,
      activeCheck: (path) => path === "/admin/companies" || path === "/admin/companies/new",
      keywords: "company registry branches add new",
    },
    {
      href: "/admin/finance",
      title: "Group finance review",
      icon: BarChart3,
      keywords: "finance overview pnl profit loss sales expenses",
    },
  ],
};

const SETUP_DIRECT_ITEMS: NavItem[] = [
  { href: "/admin/users", title: "Users & permissions", icon: Users, keywords: "access roles microsoft entra modules" },
  { href: "/admin/accounts", title: "Chart of accounts", icon: BookOpen, keywords: "ledger main sub pnl accounts" },
];

const SETUP_SUB_ITEMS: SubNavItem[] = [
  { href: "/admin/employees", title: "HR & staff setup", keywords: "staff lists employees settlements departments mapping" },
  { href: "/admin/sectors", title: "Business sectors", keywords: "sectors groups" },
  { href: "/admin/company-types", title: "Property & business types", keywords: "company types hotel villa commercial" },
  { href: "/admin/sales-sectors", title: "ERP sales mapping", keywords: "sales sectors departments erp codes" },
];

function itemMatches(needle: string, title: string, groupLabel: string, keywords = "") {
  if (!needle) return true;
  const hay = `${title} ${groupLabel} ${keywords}`.toLowerCase();
  return hay.includes(needle);
}

/** Single compact collapsible row for jumping directly to any company without cluttering the sidebar with every sector on first load. */
function JumpToCompanyCollapsible({
  companies,
  selectedCompanyId,
  query = "",
}: {
  companies: SidebarCompany[];
  selectedCompanyId: string | null;
  query?: string;
}) {
  const { state, setOpen: setSidebarOpen } = useSidebar();
  const selectedCompany = companies.find((company) => String(company.id) === selectedCompanyId) ?? null;
  const selectedSector = selectedCompany?.sector;
  const [treeOpen, setTreeOpen] = useState(Boolean(selectedCompanyId));
  const [openSectors, setOpenSectors] = useState(() => new Set(selectedSector ? [selectedSector] : []));
  const [prevCompanyId, setPrevCompanyId] = useState(selectedCompanyId);

  if (prevCompanyId !== selectedCompanyId) {
    setPrevCompanyId(selectedCompanyId);
    if (selectedCompanyId) {
      setTreeOpen(true);
      if (selectedSector) setOpenSectors((current) => new Set(current).add(selectedSector));
    }
  }

  const toggleSector = (sector: string) =>
    setOpenSectors((current) => {
      const next = new Set(current);
      if (!next.delete(sector)) next.add(sector);
      return next;
    });

  const needle = query.trim().toLowerCase();
  const filteredCompanies = needle
    ? companies.filter(
        (company) => company.name.toLowerCase().includes(needle) || company.sector.toLowerCase().includes(needle),
      )
    : companies;

  if (!filteredCompanies.length) return null;

  const isExpanded = Boolean(needle) || treeOpen;
  const sectors = [...new Set(filteredCompanies.map((company) => company.sector))].sort((a, b) => a.localeCompare(b));

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={selectedCompany ? `Jump to company (${selectedCompany.name})` : "Jump to company"}
        aria-expanded={isExpanded}
        isActive={!isExpanded && Boolean(selectedCompanyId)}
        className="nav-item"
        onClick={() => {
          if (state === "collapsed") {
            setSidebarOpen(true);
            setTreeOpen(true);
          } else {
            setTreeOpen((current) => !current);
          }
        }}
      >
        <FolderTree />
        <span className="truncate">Jump to company</span>
        <span className="ml-auto flex items-center gap-1 text-[11px] text-sidebar-foreground/55 tabular-nums">
          <span>{filteredCompanies.length}</span>
          <ChevronRight className={`size-3.5 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
        </span>
      </SidebarMenuButton>

      {isExpanded && (
        <SidebarMenuSub>
          {needle
            ? filteredCompanies.map((company) => (
                <SidebarMenuSubItem key={company.id}>
                  <SidebarMenuSubButton asChild isActive={String(company.id) === selectedCompanyId} className="nav-item">
                    <Link href={`/admin/companies/${company.id}`} title={`${company.name} (${company.sector})`}>
                      <span className="truncate">{company.name}</span>
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              ))
            : sectors.map((sector) => {
                const sectorOpen = openSectors.has(sector);
                const sectorCompanies = filteredCompanies.filter((company) => company.sector === sector);
                return (
                  <SidebarMenuSubItem key={sector}>
                    <button
                      type="button"
                      aria-expanded={sectorOpen}
                      onClick={() => toggleSector(sector)}
                      className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs font-medium text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground"
                    >
                      <Layers className="size-3 shrink-0 opacity-70" />
                      <span className="truncate">{sector}</span>
                      <ChevronRight className={`ml-auto size-3 shrink-0 transition-transform ${sectorOpen ? "rotate-90" : ""}`} />
                    </button>
                    {sectorOpen && (
                      <ul className="mt-0.5 ml-3 space-y-0.5 border-l border-sidebar-border/60 pl-2">
                        {sectorCompanies.map((company) => (
                          <li key={company.id}>
                            <SidebarMenuSubButton asChild isActive={String(company.id) === selectedCompanyId} className="nav-item">
                              <Link href={`/admin/companies/${company.id}`}>
                                <span className="truncate">{company.name}</span>
                              </Link>
                            </SidebarMenuSubButton>
                          </li>
                        ))}
                      </ul>
                    )}
                  </SidebarMenuSubItem>
                );
              })}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
}

function OrganizationSetupCollapsible({ path, needle }: { path: string; needle: string }) {
  const { state, setOpen: setSidebarOpen } = useSidebar();
  const hasActiveChild = SETUP_SUB_ITEMS.some((item) => path.startsWith(item.href));
  const [open, setOpen] = useState(hasActiveChild);
  const [prevActiveChild, setPrevActiveChild] = useState(hasActiveChild);

  if (prevActiveChild !== hasActiveChild) {
    setPrevActiveChild(hasActiveChild);
    if (hasActiveChild) setOpen(true);
  }

  const matchingSubItems = SETUP_SUB_ITEMS.filter((item) =>
    itemMatches(needle, item.title, "Setup & access Organization & mapping", item.keywords),
  );
  if (needle && matchingSubItems.length === 0) return null;

  const isExpanded = Boolean(needle) || open;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip="Organization & mapping"
        aria-expanded={isExpanded}
        isActive={!isExpanded && hasActiveChild}
        className="nav-item"
        onClick={() => {
          if (state === "collapsed") {
            setSidebarOpen(true);
            setOpen(true);
          } else {
            setOpen((current) => !current);
          }
        }}
      >
        <Settings2 />
        <span className="truncate">Organization &amp; mapping</span>
        <ChevronRight className={`ml-auto transition-transform ${isExpanded ? "rotate-90" : ""}`} />
      </SidebarMenuButton>
      {isExpanded && (
        <SidebarMenuSub>
          {matchingSubItems.map((item) => (
            <SidebarMenuSubItem key={item.href}>
              <SidebarMenuSubButton asChild isActive={path.startsWith(item.href)} className="nav-item">
                <Link href={item.href}>
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
}

function SidebarFrame({
  companies = [],
  user,
  signOutSlot,
}: {
  companies?: SidebarCompany[];
  user?: AdminSidebarUser;
  signOutSlot?: React.ReactNode;
}) {
  const path = usePathname();
  const { setOpen: setSidebarOpen } = useSidebar();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSidebarOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setSidebarOpen]);

  const companyMatch = /^\/admin\/companies\/(\d+)/.exec(path);
  const selectedCompanyId = companyMatch ? companyMatch[1] : null;

  const needle = query.trim().toLowerCase();

  const filterItems = (groupLabel: string, items: NavItem[]) =>
    items.filter((item) => itemMatches(needle, item.title, groupLabel, item.keywords));

  const overviewItems = filterItems(OVERVIEW_GROUP.label, OVERVIEW_GROUP.items);
  const dataItems = filterItems(DATA_GROUP.label, DATA_GROUP.items);
  const companiesItems = filterItems(COMPANIES_GROUP.label, COMPANIES_GROUP.items);
  const setupDirectItems = filterItems("Setup & access", SETUP_DIRECT_ITEMS);
  const hasMatchingSetupSub = SETUP_SUB_ITEMS.some((item) =>
    itemMatches(needle, item.title, "Setup & access Organization & mapping", item.keywords),
  );
  const hasMatchingCompanies = needle
    ? companies.some(
        (company) => company.name.toLowerCase().includes(needle) || company.sector.toLowerCase().includes(needle),
      )
    : companies.length > 0;

  const hasAnyMatch =
    overviewItems.length > 0 ||
    dataItems.length > 0 ||
    companiesItems.length > 0 ||
    hasMatchingCompanies ||
    setupDirectItems.length > 0 ||
    hasMatchingSetupSub;

  const renderMenuItems = (items: NavItem[]) =>
    items.map(({ href, title, icon: Icon, exact, activeCheck }) => {
      const active = activeCheck ? activeCheck(path) : exact ? path === href : path.startsWith(href);
      return (
        <SidebarMenuItem key={href}>
          <SidebarMenuButton asChild tooltip={title} isActive={active} className="nav-item">
            <Link href={href}>
              <Icon />
              {title}
            </Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
      );
    });

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3 border-b border-sidebar-border px-4 py-4 group-data-[collapsible=icon]:px-2">
        <Link
          href="/admin"
          className="flex items-center gap-3 rounded-md focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.webp"
            alt=""
            className="h-9 w-9 shrink-0 rounded-md bg-card object-contain p-1 group-data-[collapsible=icon]:h-8 group-data-[collapsible=icon]:w-8"
          />
          <div className="leading-tight group-data-[collapsible=icon]:hidden">
            <div className="font-semibold text-sidebar-accent-foreground">One Transind</div>
            <div className="text-xs text-sidebar-foreground/60">Admin console</div>
          </div>
        </Link>
        <div className="relative group-data-[collapsible=icon]:hidden">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-sidebar-foreground/50"
            aria-hidden="true"
          />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder="Find page or company..."
            aria-label="Find page or company"
            className="h-8 w-full rounded-md border border-sidebar-border/80 bg-sidebar-accent/35 pr-7 pl-8 text-xs text-sidebar-accent-foreground placeholder:text-sidebar-foreground/50 outline-none focus-visible:border-sidebar-ring focus-visible:ring-2 focus-visible:ring-sidebar-ring/50"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              aria-label="Clear filter"
              className="absolute top-1/2 right-1.5 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded text-sidebar-foreground/60 hover:text-sidebar-accent-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-sidebar-border/80 px-1 text-[10px] font-medium text-sidebar-foreground/50">
              Ctrl K
            </kbd>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {overviewItems.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-xs tracking-wider text-sidebar-foreground/50 uppercase">
              {OVERVIEW_GROUP.label}
            </SidebarGroupLabel>
            <SidebarMenu>{renderMenuItems(overviewItems)}</SidebarMenu>
          </SidebarGroup>
        )}

        {dataItems.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-xs tracking-wider text-sidebar-foreground/50 uppercase">
              {DATA_GROUP.label}
            </SidebarGroupLabel>
            <SidebarMenu>{renderMenuItems(dataItems)}</SidebarMenu>
          </SidebarGroup>
        )}

        {(companiesItems.length > 0 || hasMatchingCompanies) && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-xs tracking-wider text-sidebar-foreground/50 uppercase">
              {COMPANIES_GROUP.label}
            </SidebarGroupLabel>
            <SidebarMenu>
              {companiesItems.slice(0, 1).length > 0 && renderMenuItems(companiesItems.slice(0, 1))}
              <JumpToCompanyCollapsible companies={companies} selectedCompanyId={selectedCompanyId} query={query} />
              {companiesItems.slice(1).length > 0 && renderMenuItems(companiesItems.slice(1))}
            </SidebarMenu>
          </SidebarGroup>
        )}

        {(setupDirectItems.length > 0 || hasMatchingSetupSub) && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-xs tracking-wider text-sidebar-foreground/50 uppercase">
              Setup &amp; access
            </SidebarGroupLabel>
            <SidebarMenu>
              {renderMenuItems(setupDirectItems)}
              <OrganizationSetupCollapsible path={path} needle={needle} />
            </SidebarMenu>
          </SidebarGroup>
        )}

        {needle && !hasAnyMatch && (
          <p className="px-4 py-6 text-center text-xs text-sidebar-foreground/55">
            No matches for &ldquo;{query.trim()}&rdquo;
          </p>
        )}
      </SidebarContent>

      <SidebarFooter className="gap-1.5 border-t border-sidebar-border p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Open executive dashboards" className="nav-item">
              <Link href="/dashboard">
                <ExternalLink />
                Open executive dashboards
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        {user && (
          <div
            className="flex items-center gap-2.5 rounded-md border border-sidebar-border/80 bg-sidebar-accent/35 px-2.5 py-2 text-sidebar-foreground group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-1"
            title={user.showEmail ? `${user.name} (${user.email})` : user.name}
          >
            <span
              aria-hidden="true"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/25 text-xs font-semibold text-sidebar-accent-foreground"
            >
              {user.initials}
            </span>
            <div className="min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
              <div className="truncate text-xs font-semibold text-sidebar-accent-foreground">{user.name}</div>
              {user.showEmail && <div className="truncate text-[11px] text-sidebar-foreground/65">{user.email}</div>}
            </div>
            <div className="shrink-0 group-data-[collapsible=icon]:hidden">{signOutSlot}</div>
          </div>
        )}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** Static shell used as the Suspense fallback so the 16rem sidebar never jumps on initial stream. */
export function AdminSidebarFallback() {
  return <SidebarFrame />;
}

export function AdminSidebar({
  companies = [],
  user,
  signOutSlot,
}: {
  companies?: SidebarCompany[];
  user?: AdminSidebarUser;
  signOutSlot?: React.ReactNode;
}) {
  return <SidebarFrame companies={companies} user={user} signOutSlot={signOutSlot} />;
}
