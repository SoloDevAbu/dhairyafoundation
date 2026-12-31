/** Fare disputes: types, labels and small pure helpers. */

import type {
  AdminResolveFareDisputeInput,
  FareChangeStatus,
  FareDisputeStatus,
} from "@workspace/shared"

import type { Tone } from "@/lib/admin-dashboard-content"

import type { OpsEvent } from "./ambulance-ops-meta"
import { formatPaise } from "./rider-meta"

export type DisputeTab = Exclude<FareDisputeStatus, "none">

export const DISPUTE_STATUS_META: Record<
  DisputeTab,
  { label: string; tone: Tone }
> = {
  flagged: { label: "Flagged", tone: "primary" },
  under_review: { label: "Under review", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
}

export const DISPUTE_TABS: { value: DisputeTab; label: string }[] = [
  { value: "flagged", label: DISPUTE_STATUS_META.flagged.label },
  { value: "under_review", label: DISPUTE_STATUS_META.under_review.label },
  { value: "resolved", label: DISPUTE_STATUS_META.resolved.label },
]

export type Fares = {
  estimatedPaise: number
  /** Null on old-app bookings that never had an agreed fare. */
  agreedPaise: number | null
  /** What the driver says was collected. */
  driverPaise: number | null
  /** What the user says was paid. */
  userPaise: number | null
}

export type FareChange = {
  id: string
  previousPaise: number | null
  proposedPaise: number
  reason: string
  status: FareChangeStatus
  createdAt: string
}

export type DisputeRow = Fares & {
  id: string
  code: string
  status: DisputeTab
  completedAt: string | null
  paymentMethod: "cash" | "online"
  user: { id: string; name: string; phone: string | null }
  driver: { id: string; name: string; phone: string | null } | null
  notes: string | null
  resolvedBy: string | null
  resolvedAt: string | null
  fareChanges: FareChange[]
  events: OpsEvent[]
}

export type FareGap = { text: string; paise: number }

/**
 * The differences that make the backend flag a booking, largest first. An
 * amount that was never given is not compared.
 */
export function fareGaps(f: Fares): FareGap[] {
  const gap = (
    who: string,
    value: number | null,
    than: string,
    base: number | null
  ): FareGap | null => {
    if (value === null || base === null || value === base) return null
    const paise = value - base
    return {
      paise,
      text: `${who} ${formatPaise(Math.abs(paise))} ${paise > 0 ? "more" : "less"} than ${than}`,
    }
  }
  return [
    gap("User paid", f.userPaise, "the agreed fare", f.agreedPaise),
    gap("Driver reported", f.driverPaise, "the agreed fare", f.agreedPaise),
    gap("User paid", f.userPaise, "the driver reported", f.driverPaise),
  ]
    .filter((g) => g !== null)
    .sort((a, b) => Math.abs(b.paise) - Math.abs(a.paise))
}

export type DisputeAction = AdminResolveFareDisputeInput["status"]

/** What an admin may do next. Resolved disputes are final in the backend. */
export function disputeActions(status: DisputeTab): DisputeAction[] {
  if (status === "resolved") return []
  return ["under_review", "resolved"]
}
