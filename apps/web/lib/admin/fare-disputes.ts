import "server-only"

import { createClient } from "@/lib/supabase/server"

import { eventLabel } from "./ambulance-ops-meta"
import {
  DISPUTE_TABS,
  type DisputeRow,
  type DisputeTab,
} from "./fare-disputes-meta"
import type { Paged } from "./riders"

type Failed = { error: true }

const PAGE_SIZE = 20

/** Booking events that explain a fare. */
const FARE_EVENTS = [
  "fare_change_requested",
  "fare_change_approved",
  "fare_change_rejected",
  "user_fare_confirmed",
  "fare_mismatch_flagged",
  "fare_dispute_updated",
]

/**
 * One page of bookings with a fare mismatch. Waiting ones are oldest journey
 * first (there is no stored "flagged at" time); resolved ones newest first.
 */
export async function listFareDisputes(options: {
  tab: DisputeTab
  page: number
}): Promise<Paged<DisputeRow> | Failed> {
  const supabase = await createClient()
  const from = (options.page - 1) * PAGE_SIZE
  const resolved = options.tab === "resolved"
  const { data, error, count } = await supabase
    .from("bookings")
    .select(
      `id, booking_code, completed_at, payment_method, estimated_fare_paise, agreed_fare_paise,
       rider_reported_fare_paise, user_confirmed_fare_paise, fare_dispute_notes, fare_dispute_resolved_at,
       user:profiles!bookings_user_id_fkey(id, full_name, phone),
       resolver:profiles!bookings_fare_dispute_resolved_by_fkey(full_name),
       rider:riders!bookings_assigned_rider_id_fkey(id, profile:profiles!riders_user_id_fkey(full_name, phone)),
       changes:fare_change_requests!fare_change_requests_booking_id_fkey(id, previous_fare_paise, proposed_fare_paise, reason, status, created_at),
       events:booking_events!booking_events_booking_id_fkey(id, event_type, actor_role, created_at)`,
      { count: "exact" }
    )
    .eq("fare_mismatch", true)
    .eq("fare_dispute_status", options.tab)
    .in("events.event_type", FARE_EVENTS)
    .order("created_at", { referencedTable: "changes", ascending: true })
    .order("created_at", { referencedTable: "events", ascending: true })
    .order(resolved ? "fare_dispute_resolved_at" : "completed_at", {
      ascending: !resolved,
      nullsFirst: false,
    })
    .order("id")
    .range(from, from + PAGE_SIZE - 1)
  if (error) return { error: true }

  return {
    rows: data.map((b) => ({
      id: b.id,
      code: b.booking_code,
      status: options.tab,
      completedAt: b.completed_at,
      paymentMethod: b.payment_method,
      estimatedPaise: b.estimated_fare_paise,
      agreedPaise: b.agreed_fare_paise,
      driverPaise: b.rider_reported_fare_paise,
      userPaise: b.user_confirmed_fare_paise,
      user: {
        id: b.user.id,
        name: b.user.full_name || "Unnamed user",
        phone: b.user.phone,
      },
      driver: b.rider
        ? {
            id: b.rider.id,
            name: b.rider.profile.full_name || "Unnamed driver",
            phone: b.rider.profile.phone,
          }
        : null,
      notes: b.fare_dispute_notes,
      resolvedBy: b.resolver?.full_name || null,
      resolvedAt: b.fare_dispute_resolved_at,
      fareChanges: b.changes.map((c) => ({
        id: c.id,
        previousPaise: c.previous_fare_paise,
        proposedPaise: c.proposed_fare_paise,
        reason: c.reason,
        status: c.status,
        createdAt: c.created_at,
      })),
      events: b.events.map((e) => ({
        id: e.id,
        type: eventLabel(e.event_type),
        actorRole: e.actor_role,
        at: e.created_at,
        detail: null,
      })),
    })),
    total: count ?? data.length,
    page: options.page,
    pageSize: PAGE_SIZE,
  }
}

async function countByStatus(status: DisputeTab): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("fare_mismatch", true)
    .eq("fare_dispute_status", status)
  return error ? null : (count ?? 0)
}

/** Disputes per tab. Null when a count fails. */
export async function countFareDisputes(): Promise<Record<
  DisputeTab,
  number
> | null> {
  const counts = await Promise.all(
    DISPUTE_TABS.map(({ value }) => countByStatus(value))
  )
  if (counts.some((count) => count === null)) return null
  return Object.fromEntries(
    DISPUTE_TABS.map((t, i) => [t.value, counts[i]])
  ) as Record<DisputeTab, number>
}

/** Disputes nobody has looked at yet (sidebar badge). */
export const countFlaggedFares = () => countByStatus("flagged")
