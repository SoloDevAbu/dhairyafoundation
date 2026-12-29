import Link from "next/link"
import {
  IconChevronDown,
  IconHome,
  IconLogout,
  IconSearch,
  IconUserCircle,
} from "@tabler/icons-react"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@workspace/ui/components/avatar"
import { Button } from "@workspace/ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group"
import { Separator } from "@workspace/ui/components/separator"
import { SidebarTrigger } from "@workspace/ui/components/sidebar"

import type { AdminIdentity } from "@/lib/auth/admin-identity"
import { signOut } from "@/lib/auth/actions"
import { initials } from "@/lib/profile-content"

import { AdminBreadcrumbs } from "./admin-breadcrumbs"
import { ThemeToggle } from "./theme-toggle"

export function AdminTopbar({ admin }: { admin: AdminIdentity }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-card/95 px-3 backdrop-blur supports-backdrop-filter:bg-card/80 sm:gap-3 sm:px-6 print:hidden">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 h-5!" />

      <AdminBreadcrumbs className="hidden min-w-0 flex-1 md:block" />

      <form
        role="search"
        className="min-w-0 flex-1 md:w-64 md:flex-none xl:w-80"
      >
        {/* TODO(admin): hook up global search. */}
        <InputGroup className="h-10 border-primary/15 bg-secondary/70 dark:bg-input/30">
          <InputGroupAddon>
            <IconSearch aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Search donors, riders, bookings…"
            aria-label="Search donors, riders and bookings"
          />
        </InputGroup>
      </form>

      <div className="flex items-center gap-2">
        <ThemeToggle />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="h-11 gap-2.5 rounded-full pr-2 pl-1 sm:pl-1.5"
              aria-label={`Account menu for ${admin.name}`}
            >
              <Avatar className="size-9">
                {admin.avatarUrl ? (
                  <AvatarImage src={admin.avatarUrl} alt="" />
                ) : null}
                <AvatarFallback className="bg-primary-container text-xs font-semibold text-primary">
                  {initials(admin.name)}
                </AvatarFallback>
              </Avatar>
              <span className="hidden max-w-52 text-left leading-tight md:grid">
                <span className="truncate text-sm font-semibold">
                  {admin.name}
                </span>
                <span className="truncate text-xs font-normal text-muted-foreground">
                  {admin.email || admin.roleLabel}
                </span>
              </span>
              <IconChevronDown
                className="hidden size-4 text-muted-foreground sm:block"
                aria-hidden
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="grid gap-0.5 py-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span className="truncate">{admin.name}</span>
                <span className="shrink-0 rounded-full bg-primary-container px-2 py-0.5 text-[0.6875rem] font-semibold text-primary">
                  {admin.roleLabel}
                </span>
              </span>
              {admin.email ? (
                <span className="truncate text-xs font-normal text-muted-foreground">
                  {admin.email}
                </span>
              ) : null}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/admin/profile">
                <IconUserCircle aria-hidden />
                My Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href="/" target="_blank" rel="noopener noreferrer">
                <IconHome aria-hidden />
                View Public Site
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {/* Signs out on the server so the session cookie is cleared. */}
            <form action={signOut.bind(null, "/admin/login", "this-device")}>
              <DropdownMenuItem asChild variant="destructive">
                <button type="submit" className="w-full">
                  <IconLogout aria-hidden />
                  Sign Out
                </button>
              </DropdownMenuItem>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
