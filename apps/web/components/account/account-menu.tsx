"use client"

import Link from "next/link"
import {
  IconChevronDown,
  IconDroplet,
  IconHome,
  IconLogout,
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
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"

import { formatPhone, initials } from "@/lib/profile-content"
import { LOGIN_HREF } from "@/lib/site-content"

type AccountMenuProps = {
  name: string
  phone: string
  photo: string | null
}

export function AccountMenu({ name, phone, photo }: AccountMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className="h-12 gap-2 rounded-full bg-secondary/60 pr-3 pl-1.5"
          aria-label={`Account menu for ${name}`}
        >
          <Avatar className="size-9">
            {photo ? <AvatarImage src={photo} alt="" /> : null}
            <AvatarFallback className="bg-primary-container font-semibold text-primary">
              {initials(name)}
            </AvatarFallback>
          </Avatar>
          <IconChevronDown className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="grid gap-0.5 py-2">
          <span className="text-sm font-semibold text-foreground">{name}</span>
          <span className="font-mono text-xs font-normal text-muted-foreground">
            {formatPhone(phone)}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link href="/profile">
              <IconUserCircle aria-hidden />
              My Profile
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/request-blood">
              <IconDroplet aria-hidden />
              Request Blood
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/">
              <IconHome aria-hidden />
              Back to Home
            </Link>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {/* TODO(auth): call supabase.auth.signOut() before redirecting. */}
        <DropdownMenuItem asChild variant="destructive">
          <Link href={LOGIN_HREF}>
            <IconLogout aria-hidden />
            Sign Out
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
