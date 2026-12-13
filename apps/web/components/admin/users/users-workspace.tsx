"use client"

import * as React from "react"
import { IconSearch } from "@tabler/icons-react"
import { toast } from "sonner"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group"

import type { RegisteredUser } from "@/lib/admin-users-content"

import { SectionHeader } from "../section-header"
import { UserDetailPanel } from "./user-detail-panel"
import { UsersTable } from "./users-table"

export function UsersWorkspace({
  initialUsers,
}: {
  initialUsers: RegisteredUser[]
}) {
  // TODO(data): replace local state with Supabase mutations.
  const [users, setUsers] = React.useState(initialUsers)
  const [query, setQuery] = React.useState("")
  const [activeId, setActiveId] = React.useState<string | null>(
    initialUsers[0]?.id ?? null
  )
  const panelRef = React.useRef<HTMLDivElement>(null)

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const digits = q.replace(/\D/g, "")
    if (!q) return users
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        (digits.length > 0 && u.phone.replace(/\D/g, "").includes(digits))
    )
  }, [users, query])

  const active = users.find((u) => u.id === activeId) ?? null

  const openUser = (id: string) => {
    setActiveId(id)
    // When the panel sits below the list, bring it into view.
    requestAnimationFrame(() =>
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    )
  }

  const toggleStatus = (id: string) => {
    const user = users.find((u) => u.id === id)
    if (!user) return
    const status = user.status === "blocked" ? "active" : "blocked"
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, status } : u)))
    toast.success(
      `${user.name} ${status === "blocked" ? "blocked" : "unblocked"}`,
      {
        description:
          status === "blocked"
            ? "They can no longer book ambulances or sign in."
            : "Their account access is restored.",
      }
    )
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Registered Users (Website & App)"
        description="Citizens and patients registered on the website or ambulance app."
        action={
          <InputGroup className="h-10 w-full bg-card sm:w-72">
            <InputGroupAddon>
              <IconSearch aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              placeholder="Search name, city, or phone…"
              aria-label="Search users by name, city or phone"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </InputGroup>
        }
      />

      <div className="@container">
        <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1.4fr)_minmax(22rem,1fr)]">
          <div className="grid gap-3">
            <UsersTable
              items={visible}
              activeId={activeId}
              onOpen={openUser}
              onToggleStatus={toggleStatus}
            />
            <p className="text-xs text-muted-foreground" aria-live="polite">
              Showing {visible.length} of {users.length} users.
            </p>
          </div>

          <div ref={panelRef} className="scroll-mt-20 @4xl:sticky @4xl:top-20">
            {active ? (
              <UserDetailPanel
                key={active.id}
                user={active}
                onToggleStatus={() => toggleStatus(active.id)}
              />
            ) : (
              <p className="rounded-xl bg-card p-6 text-sm text-muted-foreground ring-1 ring-foreground/10">
                Select a user to see their bookings and payments.
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
