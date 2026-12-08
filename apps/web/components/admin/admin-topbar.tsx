import Link from "next/link"
import {
  IconBell,
  IconChevronDown,
  IconHome,
  IconLogout,
  IconSearch,
  IconUserCircle,
} from "@tabler/icons-react"

import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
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

import { ADMIN_USER } from "@/lib/admin-dashboard-content"
import { initials } from "@/lib/profile-content"

import { ThemeToggle } from "./theme-toggle"

export function AdminTopbar() {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-card/95 px-3 backdrop-blur supports-backdrop-filter:bg-card/80 sm:gap-3 sm:px-6 print:hidden">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 h-5!" />

      <form role="search" className="min-w-0 flex-1 md:max-w-md">
        {/* TODO(admin): hook up global search. */}
        <InputGroup className="h-10 border-primary/15 bg-secondary/70 dark:bg-input/30">
          <InputGroupAddon>
            <IconSearch aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Search donors, riders, bookings, or request IDs…"
            aria-label="Search donors, riders and bookings"
          />
        </InputGroup>
      </form>

      <div className="ml-auto flex items-center gap-2">
        <ThemeToggle />
        <Button
          variant="outline"
          size="icon-lg"
          className="relative"
          aria-label={`Notifications (${ADMIN_USER.notifications} unread)`}
        >
          <IconBell aria-hidden />
          <span className="absolute -top-1.5 -right-1.5 grid size-4.5 place-items-center rounded-full bg-primary font-mono text-[0.625rem] font-semibold text-primary-foreground">
            {ADMIN_USER.notifications}
          </span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="h-11 gap-2.5 rounded-full pr-2 pl-1 sm:pl-1.5"
              aria-label={`Account menu for ${ADMIN_USER.name}`}
            >
              <Avatar className="size-9">
                <AvatarFallback className="bg-primary-container text-xs font-semibold text-primary">
                  {initials(ADMIN_USER.name)}
                </AvatarFallback>
              </Avatar>
              <span className="hidden text-left leading-tight md:grid">
                <span className="text-sm font-semibold">{ADMIN_USER.name}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {ADMIN_USER.role}
                </span>
              </span>
              <IconChevronDown
                className="hidden size-4 text-muted-foreground sm:block"
                aria-hidden
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="grid gap-0.5 py-2">
              <span className="text-sm font-semibold text-foreground">
                {ADMIN_USER.name}
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                {ADMIN_USER.role}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/profile">
                <IconUserCircle aria-hidden />
                My Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/">
                <IconHome aria-hidden />
                View Public Site
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {/* TODO(auth): sign out via Supabase before redirecting. */}
            <DropdownMenuItem asChild variant="destructive">
              <Link href="/admin/login">
                <IconLogout aria-hidden />
                Sign Out
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
