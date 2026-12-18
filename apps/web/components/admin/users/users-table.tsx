"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { IconChevronRight } from "@tabler/icons-react"

import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { Button } from "@workspace/ui/components/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import type { AdminUserRow } from "@/lib/admin/users"
import { initials } from "@/lib/profile-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"
import { formatE164, formatJoined, USER_STATUS_META } from "./user-meta"

/** Registered users; the arrow (or the row) opens the user's details page. */
export function UsersTable({ items }: { items: AdminUserRow[] }) {
  const router = useRouter()

  return (
    <AdminTableCard minWidth="42rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>User</TableHead>
          <TableHead className={ADMIN_TH}>Mobile</TableHead>
          <TableHead className={ADMIN_TH}>Role</TableHead>
          <TableHead className={ADMIN_TH}>Joined</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={cn(ADMIN_TH, "w-12")}>
            <span className="sr-only">Details</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((u) => {
          const status = USER_STATUS_META[u.status]
          const name = u.name || "Unnamed user"
          const href = `/admin/users/${u.id}`
          return (
            <TableRow
              key={u.id}
              className="group cursor-pointer"
              // Mouse convenience; keyboard users tab to the arrow link.
              onClick={() => router.push(href)}
            >
              <TableCell className="py-3">
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar className="size-9">
                    <AvatarFallback className="bg-primary-container text-xs font-semibold text-primary">
                      {initials(name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="grid min-w-0">
                    <span className="truncate font-semibold">{name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {u.email ?? "No email"}
                    </span>
                  </span>
                </span>
              </TableCell>
              <TableCell className="font-mono text-sm whitespace-nowrap">
                {formatE164(u.phone)}
              </TableCell>
              <TableCell>
                <span className="inline-flex flex-wrap gap-1">
                  <TonePill
                    size="sm"
                    tone={u.role === "admin" ? "tertiary" : "neutral"}
                  >
                    {u.role === "admin" ? "Admin" : "User"}
                  </TonePill>
                  {u.isRider ? (
                    <TonePill size="sm" tone="warning">
                      Rider
                    </TonePill>
                  ) : null}
                </span>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                {formatJoined(u.createdAt)}
              </TableCell>
              <TableCell>
                <TonePill size="sm" tone={status.tone}>
                  {status.label}
                </TonePill>
              </TableCell>
              <TableCell className="text-right">
                <Button
                  asChild
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground group-hover:bg-secondary group-hover:text-primary"
                >
                  <Link
                    href={href}
                    aria-label={`View details of ${name}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <IconChevronRight aria-hidden />
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
