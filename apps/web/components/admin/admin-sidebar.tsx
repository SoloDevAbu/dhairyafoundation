"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { IconChevronDown, IconDropletFilled } from "@tabler/icons-react"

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

import {
  ADMIN_NAV,
  ADMIN_SYSTEM_NAV,
  type AdminBadges,
  type AdminNavItem,
} from "@/lib/admin-nav"
import type { AdminIdentity } from "@/lib/auth/admin-identity"
import { initials } from "@/lib/profile-content"
import { SITE } from "@/lib/site-content"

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

export function AdminSidebar({
  admin,
  badges = {},
}: {
  admin: AdminIdentity
  badges?: AdminBadges
}) {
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
              {ADMIN_NAV.map((item) =>
                item.children ? (
                  <NavGroup
                    key={item.label}
                    item={item}
                    pathname={pathname}
                    badges={badges}
                  />
                ) : (
                  <NavLeaf
                    key={item.label}
                    item={item}
                    pathname={pathname}
                    count={item.badgeKey ? badges[item.badgeKey] : null}
                  />
                )
              )}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
        <SidebarGroup className="pb-6">
          <SidebarGroupLabel className={GROUP_LABEL}>System</SidebarGroupLabel>
          <nav aria-label="System">
            <SidebarMenu className="gap-1">
              {ADMIN_SYSTEM_NAV.map((item) => (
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
              {initials(admin.name)}
            </AvatarFallback>
          </Avatar>
          <div className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-semibold text-white">
              {admin.name}
            </span>
            <span className="flex items-center gap-1.5 truncate text-xs text-sidebar-foreground/70">
              <span
                className="size-1.5 shrink-0 rounded-full bg-success"
                aria-hidden
              />
              {admin.roleLabel} · Desk live
            </span>
          </div>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

function NavLeaf({
  item,
  pathname,
  count,
}: {
  item: AdminNavItem
  pathname: string
  count?: number | null
}) {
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
      {count ? (
        <SidebarMenuBadge
          className={cn(COUNT_BADGE, active && "bg-white/25")}
          aria-label={`${count} open`}
        >
          {count}
        </SidebarMenuBadge>
      ) : null}
    </SidebarMenuItem>
  )
}

function NavGroup({
  item,
  pathname,
  badges,
}: {
  item: AdminNavItem
  pathname: string
  badges: AdminBadges
}) {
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
              const count = sub.badgeKey ? badges[sub.badgeKey] : sub.badge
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
                  {count ? (
                    <SidebarMenuBadge
                      className={cn(
                        COUNT_BADGE,
                        "top-1",
                        active && "bg-white/25"
                      )}
                      aria-label={`${count} pending`}
                    >
                      {count}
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
