"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  IconAmbulance,
  IconChartBar,
  IconChevronDown,
  IconCreditCard,
  IconDroplet,
  IconDropletFilled,
  IconFirstAidKit,
  IconHeadset,
  IconHistory,
  IconLayoutDashboard,
  IconSettings,
  IconShieldLock,
  IconWorldWww,
  type Icon,
} from "@tabler/icons-react"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@workspace/ui/components/collapsible"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
} from "@workspace/ui/components/sidebar"
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { cn } from "@workspace/ui/lib/utils"

import { ADMIN_USER } from "@/lib/admin-dashboard-content"
import { initials } from "@/lib/profile-content"
import { SITE } from "@/lib/site-content"

type SubItem = {
  label: string
  /** Omit while the route is not built yet: rendered as a non-navigable item. */
  href?: string
  badge?: number
}

type NavItem = {
  label: string
  icon: Icon
  href?: string
  children?: SubItem[]
  defaultOpen?: boolean
}

// TODO(admin): add hrefs as each admin route ships.
const NAV: NavItem[] = [
  { label: "Dashboard", icon: IconLayoutDashboard, href: "/admin" },
  {
    label: "Medical Aid",
    icon: IconFirstAidKit,
    defaultOpen: true,
    children: [
      { label: "Aid Applications", href: "/admin/aid-applications", badge: 14 },
      { label: "Verification Queue" },
      { label: "Committee Approvals" },
      { label: "Disbursements", href: "/admin/disbursements" },
      { label: "Hospital Directory", href: "/admin/hospital-directory" },
      { label: "Aid Reports", href: "/admin/aid-reports" },
    ],
  },
  {
    label: "Blood Management",
    icon: IconDroplet,
    defaultOpen: true,
    children: [
      { label: "Donor Applications", href: "/admin/donor-applications" },
      { label: "Donors List", href: "/admin/donors" },
      { label: "Blood Requests", href: "/admin/blood-requests" },
      { label: "Donor Matching & Outreach", href: "/admin/donor-matching" },
      { label: "Camps & Events", href: "/admin/camps" },
    ],
  },
  {
    label: "Ambulance App",
    icon: IconAmbulance,
    defaultOpen: true,
    children: [
      { label: "Users", href: "/admin/users" },
      { label: "Riders (Drivers)", href: "/admin/riders" },
      { label: "Rider Approvals", href: "/admin/rider-approvals", badge: 12 },
    ],
  },
  {
    label: "Finance",
    icon: IconCreditCard,
    children: [{ label: "Donations", href: "/admin/donations" }],
  },
  {
    label: "Website CMS",
    icon: IconWorldWww,
    children: [
      { label: "Pages" },
      { label: "Camps & Gallery" },
      { label: "Testimonials" },
      { label: "Team" },
    ],
  },
]

const SYSTEM_NAV: NavItem[] = [
  { label: "Reports & Analytics", icon: IconChartBar },
  { label: "Support Tickets", icon: IconHeadset },
  { label: "Roles & Permissions", icon: IconShieldLock },
  { label: "Activity Logs", icon: IconHistory },
  { label: "Settings", icon: IconSettings },
]

const COUNT_BADGE =
  "rounded-full bg-primary px-1.5 font-mono text-[0.625rem] text-primary-foreground peer-hover/menu-button:text-primary-foreground"

const GROUP_LABEL =
  "text-[0.6875rem] font-semibold tracking-wider text-sidebar-foreground/45 uppercase"

const ACTIVE_ITEM =
  "data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground data-active:shadow-sm data-active:shadow-black/30 data-active:hover:bg-sidebar-primary/90 data-active:hover:text-sidebar-primary-foreground"

/** A sub-item stays active on its nested pages (e.g. a case under its list). */
function isActivePath(href: string | undefined, pathname: string) {
  if (!href) return false
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function AdminSidebar() {
  const pathname = usePathname()

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              asChild
              tooltip={SITE.name}
              className="hover:bg-transparent"
            >
              <Link href="/admin">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
                  <IconDropletFilled className="size-4" aria-hidden />
                </span>
                <span className="grid leading-tight">
                  <span className="truncate font-semibold text-white">
                    {SITE.name}
                  </span>
                  <span className="truncate text-xs text-sidebar-foreground/70">
                    Admin &amp; Dispatch
                  </span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      {/* Scrolls without a visible bar; edges fade to hint at more items. */}
      <SidebarContent className="[mask-image:linear-gradient(to_bottom,transparent,#000_12px,#000_calc(100%-28px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <SidebarGroup>
          <SidebarGroupLabel className={GROUP_LABEL}>
            Operations
          </SidebarGroupLabel>
          <nav aria-label="Operations">
            <SidebarMenu className="gap-1">
              {NAV.map((item) =>
                item.children ? (
                  <NavGroup key={item.label} item={item} pathname={pathname} />
                ) : (
                  <NavLeaf key={item.label} item={item} pathname={pathname} />
                )
              )}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
        <SidebarGroup className="pb-6">
          <SidebarGroupLabel className={GROUP_LABEL}>System</SidebarGroupLabel>
          <nav aria-label="System">
            <SidebarMenu className="gap-1">
              {SYSTEM_NAV.map((item) => (
                <NavLeaf key={item.label} item={item} pathname={pathname} />
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <div className="flex items-center gap-2.5 rounded-lg bg-sidebar-accent p-2 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0">
          <Avatar className="size-8 shrink-0">
            <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
              {initials(ADMIN_USER.name)}
            </AvatarFallback>
          </Avatar>
          <div className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-semibold text-white">
              {ADMIN_USER.name}
            </span>
            <span className="flex items-center gap-1.5 truncate text-xs text-sidebar-foreground/70">
              <span
                className="size-1.5 shrink-0 rounded-full bg-success"
                aria-hidden
              />
              {ADMIN_USER.role} · Desk live
            </span>
          </div>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

function NavLeaf({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = item.href === pathname
  const content = (
    <>
      <item.icon aria-hidden />
      <span>{item.label}</span>
    </>
  )

  return (
    <SidebarMenuItem>
      {item.href ? (
        <SidebarMenuButton
          asChild
          isActive={active}
          tooltip={item.label}
          className={ACTIVE_ITEM}
        >
          <Link href={item.href} aria-current={active ? "page" : undefined}>
            {content}
          </Link>
        </SidebarMenuButton>
      ) : (
        <SidebarMenuButton tooltip={item.label}>{content}</SidebarMenuButton>
      )}
    </SidebarMenuItem>
  )
}

function NavGroup({ item, pathname }: { item: NavItem; pathname: string }) {
  const childActive = item.children?.some((c) => isActivePath(c.href, pathname))

  return (
    <Collapsible
      asChild
      defaultOpen={item.defaultOpen || childActive}
      className="group/collapsible"
    >
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton
            tooltip={item.label}
            className="font-semibold text-white/90 [&>svg:first-child]:text-sidebar-foreground/60"
          >
            <item.icon aria-hidden />
            <span>{item.label}</span>
            <IconChevronDown
              className="ml-auto text-sidebar-foreground/50 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-180"
              aria-hidden
            />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <SidebarMenuSub className="mt-0.5 mr-0 ml-4 gap-0.5 border-sidebar-border pr-0 pl-2">
            {item.children?.map((sub) => {
              const active = isActivePath(sub.href, pathname)
              return (
                <SidebarMenuSubItem key={sub.label}>
                  {sub.href ? (
                    <SidebarMenuSubButton
                      asChild
                      isActive={active}
                      className={ACTIVE_ITEM}
                    >
                      <Link
                        href={sub.href}
                        aria-current={active ? "page" : undefined}
                      >
                        <span>{sub.label}</span>
                      </Link>
                    </SidebarMenuSubButton>
                  ) : (
                    <SidebarMenuSubButton className="text-sidebar-foreground/75">
                      <span>{sub.label}</span>
                    </SidebarMenuSubButton>
                  )}
                  {sub.badge ? (
                    <SidebarMenuBadge
                      className={cn(
                        COUNT_BADGE,
                        "top-1",
                        active && "bg-white/25"
                      )}
                      aria-label={`${sub.badge} pending`}
                    >
                      {sub.badge}
                    </SidebarMenuBadge>
                  ) : null}
                </SidebarMenuSubItem>
              )
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  )
}
