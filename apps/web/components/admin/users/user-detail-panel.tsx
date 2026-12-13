import type { RegisteredUser } from "@/lib/admin-users-content"

import { formatValue } from "../format"
import { UserStatusButton } from "./user-status-button"

export function UserDetailPanel({
  user,
  onToggleStatus,
}: {
  user: RegisteredUser
  onToggleStatus: () => void
}) {
  const blocked = user.status === "blocked"
  return (
    <section
      aria-labelledby="user-detail-heading"
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <header className="flex items-start justify-between gap-3 border-b pb-4">
        <div className="grid gap-1">
          <p className="font-mono text-xs font-semibold text-primary">
            {user.id}
          </p>
          <h2 id="user-detail-heading" className="text-xl font-semibold">
            {user.name}
          </h2>
          <p className="font-mono text-xs text-muted-foreground">
            {user.phone} · {user.city}
          </p>
        </div>
        <UserStatusButton
          status={user.status}
          name={user.name}
          label={blocked ? "Unblock User" : "Block User"}
          className="h-8 px-3"
          onToggle={onToggleStatus}
        />
      </header>

      <div className="grid gap-2.5">
        <h3 className="text-sm font-semibold">
          Booking History ({user.bookingCount})
        </h3>
        {user.recentBookings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No bookings yet.</p>
        ) : (
          <ul className="grid gap-2">
            {user.recentBookings.map((b) => (
              <li
                key={b.id}
                className="flex items-start justify-between gap-3 rounded-lg bg-secondary/70 px-3 py-2.5"
              >
                <div className="grid gap-0.5">
                  <span className="text-sm font-semibold">
                    {b.id} · {b.service}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {b.from} → {b.to}
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums">
                  {formatValue(b.amount, "inr")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-1 border-t pt-4">
        <h3 className="text-sm font-semibold">Payments &amp; Complaints</h3>
        <p className="text-sm text-muted-foreground">
          Total Paid: {formatValue(user.totalPaid, "inr")} via{" "}
          {user.paymentMethod} · {user.openComplaints} Open Complaint
          {user.openComplaints === 1 ? "" : "s"}
        </p>
      </div>
    </section>
  )
}
