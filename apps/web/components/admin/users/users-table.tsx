import { IconCheck } from "@tabler/icons-react"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import {
  USER_STATUS_META,
  type RegisteredUser,
} from "@/lib/admin-users-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"
import { UserStatusButton } from "./user-status-button"

export function UsersTable({
  items,
  activeId,
  onOpen,
  onToggleStatus,
}: {
  items: RegisteredUser[]
  activeId: string | null
  onOpen: (id: string) => void
  onToggleStatus: (id: string) => void
}) {
  return (
    <AdminTableCard minWidth="44rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>User</TableHead>
          <TableHead className={ADMIN_TH}>Blood</TableHead>
          <TableHead className={ADMIN_TH}>City</TableHead>
          <TableHead className={ADMIN_TH}>Verified Phone</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={cn(ADMIN_TH, "text-right")}>Action</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={6}
              className="py-10 text-center text-muted-foreground"
            >
              No users match this search.
            </TableCell>
          </TableRow>
        ) : (
          items.map((u) => {
            const active = u.id === activeId
            return (
              <TableRow
                key={u.id}
                data-state={active ? "selected" : undefined}
                className={cn(
                  "cursor-pointer data-[state=selected]:bg-secondary/60",
                  active && "shadow-[inset_3px_0_0_var(--primary)]"
                )}
                onClick={() => onOpen(u.id)}
              >
                <TableCell className="py-3">
                  <button
                    type="button"
                    className="grid gap-0.5 text-left outline-none focus-visible:underline"
                    aria-pressed={active}
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(u.id)
                    }}
                  >
                    <span className="font-semibold">{u.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {u.id}
                    </span>
                  </button>
                </TableCell>
                <TableCell className="font-mono font-semibold text-primary">
                  {u.bloodGroup}
                </TableCell>
                <TableCell>{u.city}</TableCell>
                <TableCell className="font-mono text-sm whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    {u.phone}
                    {u.phoneVerified ? (
                      <IconCheck
                        className="size-4 text-success"
                        aria-label="Verified"
                      />
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>
                  <TonePill size="sm" tone={USER_STATUS_META[u.status].tone}>
                    {USER_STATUS_META[u.status].label}
                  </TonePill>
                </TableCell>
                <TableCell className="text-right">
                  <UserStatusButton
                    status={u.status}
                    name={u.name}
                    onToggle={() => onToggleStatus(u.id)}
                  />
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </AdminTableCard>
  )
}
