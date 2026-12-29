import "server-only"

import type { ComplaintCategory } from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

import {
  COMPLAINT_TABS,
  type ComplaintFilter,
  type ComplaintRow,
} from "./complaints-meta"
import type { Paged } from "./riders"

type Failed = { error: true }

const PAGE_SIZE = 20

const named = (person: { id: string; full_name: string } | null) =>
  person ? { id: person.id, name: person.full_name || "Unnamed" } : null

/** One page of complaints; open and in-review ones oldest first. */
export async function listComplaints(options: {
  filter: ComplaintFilter
  category?: ComplaintCategory
  page: number
}): Promise<Paged<ComplaintRow> | Failed> {
  const supabase = await createClient()
  const from = (options.page - 1) * PAGE_SIZE
  let request = supabase
    .from("complaints")
    .select(
      `id, category, description, status, created_at, resolution_notes, resolved_at,
       reporter:profiles!complaints_reporter_user_id_fkey(id, full_name, phone),
       owner:profiles!complaints_assigned_to_fkey(id, full_name),
       resolver:profiles!complaints_resolved_by_fkey(id, full_name),
       booking:bookings!complaints_booking_id_fkey(id, booking_code),
       rider:riders!complaints_against_rider_id_fkey(id, profile:profiles!riders_user_id_fkey(id, full_name))`,
      { count: "exact" }
    )
    .order("created_at", {
      ascending: options.filter === "open" || options.filter === "in_review",
    })
    .order("id")
    .range(from, from + PAGE_SIZE - 1)
  if (options.filter !== "all") request = request.eq("status", options.filter)
  if (options.category) request = request.eq("category", options.category)

  const { data, error, count } = await request
  if (error) return { error: true }
  return {
    rows: data.map((c) => ({
      id: c.id,
      category: c.category,
      description: c.description,
      status: c.status,
      createdAt: c.created_at,
      reporter: {
        id: c.reporter.id,
        name: c.reporter.full_name || "Unnamed user",
        phone: c.reporter.phone,
      },
      driver: c.rider
        ? {
            id: c.rider.id,
            name: c.rider.profile.full_name || "Unnamed driver",
          }
        : null,
      booking: c.booking
        ? { id: c.booking.id, code: c.booking.booking_code }
        : null,
      owner: named(c.owner),
      notes: c.resolution_notes,
      resolvedBy: named(c.resolver)?.name ?? null,
      resolvedAt: c.resolved_at,
    })),
    total: count ?? data.length,
    page: options.page,
    pageSize: PAGE_SIZE,
  }
}

/** Complaints per tab, within the chosen category. Null when a count fails. */
export async function countComplaints(
  category?: ComplaintCategory
): Promise<Record<ComplaintFilter, number> | null> {
  const supabase = await createClient()
  const results = await Promise.all(
    COMPLAINT_TABS.map(({ value }) => {
      let request = supabase
        .from("complaints")
        .select("id", { count: "exact", head: true })
      if (value !== "all") request = request.eq("status", value)
      if (category) request = request.eq("category", category)
      return request
    })
  )
  if (results.some((r) => r.error)) return null
  return Object.fromEntries(
    COMPLAINT_TABS.map((t, i) => [t.value, results[i]!.count ?? 0])
  ) as Record<ComplaintFilter, number>
}

/** Complaints nobody has picked up yet (sidebar badge). */
export async function countOpenComplaints(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("complaints")
    .select("id", { count: "exact", head: true })
    .eq("status", "open")
  return error ? null : (count ?? 0)
}

/** Active admins who can own a complaint. */
export async function listComplaintOwners(): Promise<
  { id: string; name: string }[]
> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .eq("role", "admin")
    .eq("account_status", "active")
    .order("full_name")
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.full_name || p.email || "Admin",
  }))
}
