"use client"

import Link from "next/link"
import {
  IconChevronDown,
  IconDevices,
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

import { signOut } from "@/lib/auth/actions"
import { formatPhone, initials } from "@/lib/profile-content"

type AccountMenuProps = {
  name: string
  /** 10-digit Indian mobile, or empty for email-only accounts. */
  phone: string
  /** Shown when there is no phone. */
  email?: string | null
  photo: string | null
  /**
   * Signs out in the browser instead of through the Server Action form. Used
   * by the public site header, which reads the session in the browser.
   */
  onSignOut?: (where: SignOutWhere) => void
}

type SignOutWhere = "this-device" | "all-devices"

const SIGN_OUT_ITEMS = [
  { where: "this-device", label: "Sign Out", Icon: IconLogout },
  { where: "all-devices", label: "Sign Out All Devices", Icon: IconDevices },
] as const

export function AccountMenu({
  name,
  phone,
  email,
  photo,
  onSignOut,
}: AccountMenuProps) {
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
            {phone ? formatPhone(phone) : (email ?? "")}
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
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {SIGN_OUT_ITEMS.map(({ where, label, Icon }) =>
          onSignOut ? (
            <DropdownMenuItem
              key={where}
              variant="destructive"
              onSelect={() => onSignOut(where)}
            >
              <Icon aria-hidden />
              {label}
            </DropdownMenuItem>
          ) : (
            /* Signs out on the server so the session cookie is cleared. */
            <form key={where} action={signOut.bind(null, "/", where)}>
              <DropdownMenuItem asChild variant="destructive">
                <button type="submit" className="w-full">
                  <Icon aria-hidden />
                  {label}
                </button>
              </DropdownMenuItem>
            </form>
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
