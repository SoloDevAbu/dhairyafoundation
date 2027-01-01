import "server-only"

import {
  v2LiveLocationResultSchema,
  type IntakeMode,
  type V2RequestStatus,
} from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

import {
  BOOKING_TABS,
  eventLabel,
  followUpReason,
  LIVE_STATUSES,
  noShowNotes,
  REQUEST_TABS,
  type BookingDetail,
  type BookingRow,
  type BookingTab,
  type FollowUp,
  type OpsEvent,
  type RequestDetail,
  type RequestRow,
  type RequestTab,
} from "./ambulance-ops-meta"
import { istDay } from "./ist-day"
import type { Paged } from "./riders"
import { cleanSearch } from "./users"

type Failed = { error: true }
type Supabase = Awaited<ReturnType<typeof createClient>>

const PAGE_SIZE = 20
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isUuid = (value: string) => UUID_RE.test(value)

/** A collecting request past its deadline is expired, even before cleanup. */
const effectiveStatus = (status: V2RequestStatus, expiresAt: string) =>
  status === "collecting" && Date.parse(expiresAt) <= Date.now()
    ? "expired"
    : status

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

type ListedRequest = {
  id: string
  requester_name: string | null
  city_label: string | null
  pickup_coarse_label: string
  destination_coarse_label: string
  distance_metres: number
  status: V2RequestStatus
  created_at: string
  expires_at: string
  recipient_count: number
  delivery_counts: Record<string, number>
  response_counts: Record<string, number>
  booking: { id: string; booking_code: string } | null
}

/** One page of requests from `admin_list_requests` (coarse places only). */
export async function listRequests(options: {
  tab: RequestTab
  cityId?: string
  /** India day the request was made (`YYYY-MM-DD`). */
  date?: string
  page: number
}): Promise<Paged<RequestRow> | Failed> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("admin_list_requests", {
    p_status: options.tab,
    p_city_id: options.cityId,
    p_date: options.date,
    p_page: options.page,
    p_page_size: PAGE_SIZE,
  })
  if (error || !data) return { error: true }

  const result = data as unknown as {
    items: ListedRequest[]
    pagination: { total: number }
  }
  const sum = (counts: Record<string, number>, ...keys: string[]) =>
    keys.reduce((total, key) => total + (counts[key] ?? 0), 0)

  return {
    rows: result.items.map((r) => ({
      id: r.id,
      requester: r.requester_name || "Unnamed user",
      city: r.city_label ?? "—",
      pickupArea: r.pickup_coarse_label,
      destinationArea: r.destination_coarse_label,
      distanceMetres: r.distance_metres,
      status: r.status,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      recipients: r.recipient_count,
      delivered: sum(r.delivery_counts, "delivered", "partial"),
      failedDeliveries: sum(r.delivery_counts, "failed"),
      accepted: sum(r.response_counts, "accepted", "selected", "not_selected"),
      declined: sum(r.response_counts, "rejected", "withdrawn"),
      booking: r.booking
        ? { id: r.booking.id, code: r.booking.booking_code }
        : null,
    })),
    total: result.pagination.total,
    page: options.page,
    pageSize: PAGE_SIZE,
  }
}

/** Requests per tab. Null when a count fails. */
export async function countRequests(
  cityId?: string,
  date?: string
): Promise<Record<RequestTab, number> | null> {
  const supabase = await createClient()
  const now = new Date().toISOString()
  const day = istDay(date)
  const results = await Promise.all(
    REQUEST_TABS.map(({ value }) => {
      let request = supabase
        .from("ambulance_requests")
        .select("id", { count: "exact", head: true })
      if (cityId) request = request.eq("city_id", cityId)
      if (day) {
        request = request.gte("created_at", day.from).lt("created_at", day.to)
      }
      if (value === "collecting") {
        return request.eq("status", "collecting").gt("expires_at", now)
      }
      if (value === "expired") {
        return request.or(
          `status.eq.expired,and(status.eq.collecting,expires_at.lte.${now})`
        )
      }
      return request.eq("status", value)
    })
  )
  if (results.some((r) => r.error)) return null
  return Object.fromEntries(
    REQUEST_TABS.map((t, i) => [t.value, results[i]!.count ?? 0])
  ) as Record<RequestTab, number>
}

/**
 * What the team should call about now: requests nobody can take or that did
 * not reach drivers, and bookings late to start. Null when it cannot load.
 */
export async function getFollowUps(): Promise<{
  requests: FollowUp[]
  lateBookings: number
} | null> {
  const [collecting, uncovered, bookings] = await Promise.all([
    listRequests({ tab: "collecting", page: 1 }),
    listRequests({ tab: "no_drivers_available", page: 1 }),
    countBookings(),
  ])
  if ("error" in collecting || "error" in uncovered || !bookings) return null
  const requests = [...collecting.rows, ...uncovered.rows].flatMap((r) => {
    const reason = followUpReason(r)
    return reason
      ? [
          {
            id: r.id,
            requester: r.requester,
            city: r.city,
            createdAt: r.createdAt,
            reason,
          },
        ]
      : []
  })
  return { requests: requests.slice(0, 5), lateBookings: bookings.late }
}

/** Whether the app takes new ambulance requests. Null when unknown. */
export async function getIntakeMode(): Promise<IntakeMode | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("public_service_settings")
    .select("intake_mode")
    .maybeSingle()
  return data?.intake_mode ?? null
}

/** One request with every driver's answer and its timeline. */
export async function getRequestDetail(
  id: string
): Promise<RequestDetail | null | Failed> {
  if (!isUuid(id)) return null
  const supabase = await createClient()
  const [request, responses, booking] = await Promise.all([
    supabase
      .from("ambulance_requests")
      .select(
        "id, status, created_at, expires_at, cancellation_reason, pickup_coarse_label, destination_coarse_label, distance_metres, city:service_cities(label), user:profiles!ambulance_requests_user_id_fkey(full_name, phone)"
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("driver_responses")
      .select(
        "id, rider_id, status, responded_at, rate_paise_per_km, estimated_fare_paise, ambulance:ambulances(category)"
      )
      .eq("request_id", id)
      .order("responded_at", { ascending: true, nullsFirst: false }),
    supabase
      .from("bookings")
      .select("id, booking_code, scheduled_start_at")
      .eq("request_id", id)
      .maybeSingle(),
  ])
  if (request.error || responses.error || booking.error) return { error: true }
  if (!request.data) return null

  const names = await riderNames(
    supabase,
    responses.data.map((r) => r.rider_id)
  )
  const events = await loadEvents(
    supabase,
    { requestId: id },
    new Map(responses.data.map((r) => [r.id, names.get(r.rider_id) ?? null]))
  )
  if (!events) return { error: true }

  const r = request.data
  return {
    id: r.id,
    requester: r.user?.full_name || "Unnamed user",
    requesterPhone: r.user?.phone ?? null,
    city: r.city?.label ?? "—",
    pickupArea: r.pickup_coarse_label,
    destinationArea: r.destination_coarse_label,
    distanceMetres: r.distance_metres,
    status: effectiveStatus(r.status, r.expires_at),
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    cancellationReason: r.cancellation_reason,
    responses: responses.data.map((x) => ({
      id: x.id,
      riderId: x.rider_id,
      driver: names.get(x.rider_id) ?? "Driver",
      category: x.ambulance?.category ?? null,
      ratePaisePerKm: x.rate_paise_per_km,
      estimatePaise: x.estimated_fare_paise,
      status: x.status,
      at: x.responded_at,
    })),
    events,
    booking: booking.data
      ? {
          id: booking.data.id,
          code: booking.data.booking_code,
          scheduledStart: booking.data.scheduled_start_at,
        }
      : null,
  }
}

async function riderNames(supabase: Supabase, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>()
  const { data } = await supabase
    .from("riders")
    .select("id, profile:profiles!riders_user_id_fkey(full_name)")
    .in("id", ids)
  return new Map(
    (data ?? []).map((r) => [r.id, r.profile?.full_name || "Driver"])
  )
}

/** Timeline of a request and/or its booking, oldest first. Null on failure. */
async function loadEvents(
  supabase: Supabase,
  of: { requestId?: string | null; bookingId?: string },
  responseDrivers = new Map<string, string | null>()
): Promise<OpsEvent[] | null> {
  const filters = [
    of.requestId ? `request_id.eq.${of.requestId}` : null,
    of.bookingId ? `booking_id.eq.${of.bookingId}` : null,
  ].filter(Boolean)
  const { data, error } = await supabase
    .from("booking_events")
    .select("id, event_type, actor_role, created_at, to_status, response_id")
    .or(filters.join(","))
    .order("created_at", { ascending: true })
    .limit(300)
  if (error) return null
  return data.map((e) => ({
    id: e.id,
    type: eventLabel(e.event_type, e.to_status),
    actorRole: e.actor_role,
    at: e.created_at,
    detail: e.response_id ? (responseDrivers.get(e.response_id) ?? null) : null,
  }))
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

const BOOKING_COLUMNS =
  "id, booking_code, dispatch_mode, status, created_at, scheduled_start_at, expected_end_at, schedule_revision, payment_method, ride_payment_status, agreed_fare_paise, estimated_fare_paise, assigned_rider_id, city:service_cities(label), user:profiles!bookings_user_id_fkey(full_name, phone), rider:riders!bookings_assigned_rider_id_fkey(vehicle_number, profile:profiles!riders_user_id_fkey(full_name, phone)), ambulance:ambulances(registration_number, category)" as const

function bookingQuery(supabase: Supabase) {
  return supabase.from("bookings").select(BOOKING_COLUMNS, { count: "exact" })
}
type BookingRecord = NonNullable<
  Awaited<ReturnType<typeof bookingQuery>>["data"]
>[number]

const toBookingRow = (b: BookingRecord): BookingRow => ({
  id: b.id,
  code: b.booking_code,
  legacy: b.dispatch_mode !== "user_selected",
  city: b.city?.label ?? null,
  user: b.user?.full_name || "Unnamed user",
  userPhone: b.user?.phone ?? null,
  driver: b.rider ? b.rider.profile?.full_name || "Driver" : null,
  driverPhone: b.rider?.profile?.phone ?? null,
  riderId: b.assigned_rider_id,
  vehicle: b.ambulance?.registration_number ?? b.rider?.vehicle_number ?? null,
  category: b.ambulance?.category ?? null,
  status: b.status,
  createdAt: b.created_at,
  scheduledStart: b.scheduled_start_at,
  expectedEnd: b.expected_end_at,
  revision: b.schedule_revision,
  paymentMethod: b.payment_method,
  paid: b.ride_payment_status === "captured",
  farePaise: b.agreed_fare_paise ?? b.estimated_fare_paise,
})

type Filterable<T> = {
  eq(column: string, value: string): T
  neq(column: string, value: string): T
  in(column: string, values: readonly string[]): T
  gte(column: string, value: string): T
  lt(column: string, value: string): T
}

/** Applies a board tab to a bookings query. */
function byTab<T extends Filterable<T>>(query: T, tab: BookingTab): T {
  if (tab === "legacy") return query.neq("dispatch_mode", "user_selected")
  const v2 = query.eq("dispatch_mode", "user_selected")
  const now = new Date().toISOString()
  switch (tab) {
    case "upcoming":
      return v2.eq("status", "confirmed").gte("scheduled_start_at", now)
    case "late":
      return v2.eq("status", "confirmed").lt("scheduled_start_at", now)
    case "live":
      return v2.in("status", LIVE_STATUSES)
    case "completed":
      return v2.eq("status", "completed")
    case "closed":
      return v2.in("status", ["cancelled", "no_show"])
  }
}

/** Old app bookings have no pickup time, so their creation time is used. */
const boardTime = (tab: BookingTab) =>
  tab === "legacy" ? "created_at" : "scheduled_start_at"

/** One page of the bookings board, searchable by booking code. */
export async function listBookings(options: {
  tab: BookingTab
  cityId?: string
  /** Only this driver's bookings (`riders.id`). */
  riderId?: string
  /** India day of the pickup (`YYYY-MM-DD`). */
  date?: string
  query?: string
  page: number
}): Promise<Paged<BookingRow> | Failed> {
  const supabase = await createClient()
  const from = (options.page - 1) * PAGE_SIZE
  const soonestFirst = options.tab === "upcoming" || options.tab === "late"

  let request = byTab(bookingQuery(supabase), options.tab)
    .order(boardTime(options.tab), { ascending: soonestFirst })
    .range(from, from + PAGE_SIZE - 1)
  if (options.cityId) request = request.eq("city_id", options.cityId)
  if (options.riderId) {
    request = request.eq("assigned_rider_id", options.riderId)
  }
  const day = istDay(options.date)
  if (day) {
    const time = boardTime(options.tab)
    request = request.gte(time, day.from).lt(time, day.to)
  }
  const search = cleanSearch(options.query ?? "")
  if (search) request = request.ilike("booking_code", `%${search}%`)

  const { data, error, count } = await request
  if (error) return { error: true }
  return {
    rows: data.map(toBookingRow),
    total: count ?? data.length,
    page: options.page,
    pageSize: PAGE_SIZE,
  }
}

/** Drivers for the bookings filter, by name; the vehicle tells namesakes apart. */
export async function listDriverOptions() {
  const supabase = await createClient()
  const { data } = await supabase
    .from("riders")
    .select(
      "id, vehicle_number, profile:profiles!riders_user_id_fkey(full_name)"
    )
  return (data ?? [])
    .map((r) => ({
      id: r.id,
      label: [r.profile?.full_name || "Driver", r.vehicle_number]
        .filter(Boolean)
        .join(" · "),
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

/** Bookings per tab. Null when a count fails. */
export async function countBookings(
  cityId?: string,
  date?: string,
  riderId?: string
): Promise<Record<BookingTab, number> | null> {
  const supabase = await createClient()
  const day = istDay(date)
  const results = await Promise.all(
    BOOKING_TABS.map(({ value }) => {
      let request = byTab(
        supabase.from("bookings").select("id", { count: "exact", head: true }),
        value
      )
      if (cityId) request = request.eq("city_id", cityId)
      if (riderId) request = request.eq("assigned_rider_id", riderId)
      if (day) {
        const time = boardTime(value)
        request = request.gte(time, day.from).lt(time, day.to)
      }
      return request
    })
  )
  if (results.some((r) => r.error)) return null
  return Object.fromEntries(
    BOOKING_TABS.map((t, i) => [t.value, results[i]!.count ?? 0])
  ) as Record<BookingTab, number>
}

/** One booking with its fare, timeline and, on a live trip, the location. */
export async function getBookingDetail(
  id: string
): Promise<BookingDetail | null | Failed> {
  if (!isUuid(id)) return null
  const supabase = await createClient()
  const [row, extra] = await Promise.all([
    bookingQuery(supabase).eq("id", id).maybeSingle(),
    supabase
      .from("bookings")
      .select(
        `request_id, selected_response_id, pickup_address, pickup_landmark, destination_address, patient_name, patient_phone, emergency_notes, estimated_distance_meters, per_km_rate_paise_snapshot, commission_rate_bps_snapshot, cancellation_reason, cancelled_by_role, no_show_evidence,
         estimated_fare_paise, agreed_fare_paise, rider_reported_fare_paise, user_confirmed_fare_paise, fare_dispute_status,
         changes:fare_change_requests!fare_change_requests_booking_id_fkey(id, previous_fare_paise, proposed_fare_paise, reason, status, created_at),
         rating:ride_feedback!ride_feedback_booking_id_fkey(id, rating, comment, created_at)`
      )
      .eq("id", id)
      .order("created_at", { referencedTable: "changes", ascending: true })
      .maybeSingle(),
  ])
  if (row.error || extra.error) return { error: true }
  if (!row.data || !extra.data) return null

  const booking = toBookingRow(row.data)
  const b = extra.data
  const live = LIVE_STATUSES.some((s) => s === booking.status)
  const [events, location] = await Promise.all([
    loadEvents(
      supabase,
      { requestId: b.request_id, bookingId: id },
      new Map(
        b.selected_response_id ? [[b.selected_response_id, booking.driver]] : []
      )
    ),
    live ? supabase.rpc("get_live_location", { p_booking_id: id }) : null,
  ])
  if (!events) return { error: true }
  const parsed = v2LiveLocationResultSchema.safeParse(location?.data)

  return {
    ...booking,
    requestId: b.request_id,
    pickupAddress: b.pickup_address,
    pickupLandmark: b.pickup_landmark,
    destination: b.destination_address,
    patientName: b.patient_name,
    patientPhone: b.patient_phone,
    notes: b.emergency_notes,
    distanceMetres: b.estimated_distance_meters,
    ratePaisePerKm: b.per_km_rate_paise_snapshot,
    commissionBps: b.commission_rate_bps_snapshot,
    cancelReason: b.cancellation_reason,
    cancelledByRole: b.cancelled_by_role,
    noShowNotes: noShowNotes(b.no_show_evidence),
    fares: {
      estimatedPaise: b.estimated_fare_paise,
      agreedPaise: b.agreed_fare_paise,
      driverPaise: b.rider_reported_fare_paise,
      userPaise: b.user_confirmed_fare_paise,
    },
    fareChanges: b.changes.map((c) => ({
      id: c.id,
      previousPaise: c.previous_fare_paise,
      proposedPaise: c.proposed_fare_paise,
      reason: c.reason,
      status: c.status,
      createdAt: c.created_at,
    })),
    disputeStatus: b.fare_dispute_status,
    rating: b.rating
      ? {
          id: b.rating.id,
          rating: b.rating.rating,
          comment: b.rating.comment,
          createdAt: b.rating.created_at,
        }
      : null,
    events,
    location: parsed.success
      ? {
          active: parsed.data.tracking_active,
          lat: parsed.data.latitude,
          lng: parsed.data.longitude,
          updatedAt: parsed.data.updated_at,
          stale: parsed.data.is_stale ?? true,
        }
      : null,
  }
}
