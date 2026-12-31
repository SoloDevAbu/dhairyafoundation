import type {
  AmbulanceCategory,
  BookingStatus,
  ResponseStatus,
} from "@/features/booking/types"
import {
  type ApiResult,
  callFunction,
  callRpc,
  pgFailure,
  submitOnce,
} from "@/services/api"
import { supabase } from "@/services/supabase"

/**
 * Ambulance V2 for approved drivers (docs/api-contracts.md): eligibility, city
 * requests, calendar, live journey and location. The server checks every step.
 */

const ms = (iso: string) => Date.parse(iso)

// ---- Eligibility and own card ------------------------------------------------

export type Eligibility = {
  requestsEnabled: boolean
  receiving: boolean
  hoursSet: boolean
  /** Server codes, e.g. `KYC_DOCUMENTS_INCOMPLETE`. */
  blocking: string[]
  duesPaise: number
  unpaidCashRides: number
  maxUnpaidCashRides: number
  duesBlocked: boolean
}

type EligibilityRow = {
  is_currently_receiving_requests: boolean
  requests_enabled: boolean
  checks: { working_hours_configured: boolean }
  dues_summary: {
    unpaid_cash_rides_count: number
    max_unpaid_cash_rides: number
    commission_due_paise: number
    is_dues_blocked: boolean
  }
  blocking_reasons: string[] | null
}

export async function getEligibility(): Promise<ApiResult<Eligibility>> {
  const r = await callRpc<EligibilityRow>("get_driver_v2_eligibility")
  if (!r.ok) return r
  const d = r.data
  return {
    ok: true,
    data: {
      requestsEnabled: d.requests_enabled,
      receiving: d.is_currently_receiving_requests,
      hoursSet: d.checks.working_hours_configured,
      blocking: d.blocking_reasons ?? [],
      duesPaise: d.dues_summary.commission_due_paise,
      unpaidCashRides: d.dues_summary.unpaid_cash_rides_count,
      maxUnpaidCashRides: d.dues_summary.max_unpaid_cash_rides,
      duesBlocked: d.dues_summary.is_dues_blocked,
    },
  }
}

export const setAvailability = (enabled: boolean) =>
  callRpc<unknown>("set_request_availability", { p_enabled: enabled })

export type OwnCard = {
  ratePaisePerKm: number | null
  vehicleNumber: string | null
  vehicleModel: string | null
  category: AmbulanceCategory | null
  /** Facilities the NGO has verified; users see only these. */
  facilities: string[]
}

/** The signed-in driver's own card: rate, primary ambulance and facilities. */
export async function getOwnCard(riderId: string): Promise<ApiResult<OwnCard>> {
  const [rider, ambulance] = await Promise.all([
    supabase
      .from("riders")
      .select("rate_paise_per_km, vehicle_number, vehicle_model")
      .eq("id", riderId)
      .maybeSingle(),
    supabase
      .from("ambulances")
      .select("id, registration_number, model, category")
      .eq("rider_id", riderId)
      .eq("is_primary", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  const error = rider.error ?? ambulance.error
  if (error) return pgFailure(error)

  let facilities: string[] = []
  if (ambulance.data) {
    const assigned = await supabase
      .from("ambulance_facility_assignments")
      .select("ambulance_facilities(label)")
      .eq("ambulance_id", ambulance.data.id)
      .eq("verification_status", "verified")
    if (assigned.error) return pgFailure(assigned.error)
    facilities = (
      assigned.data as unknown as {
        ambulance_facilities: { label: string } | null
      }[]
    ).flatMap((a) => a.ambulance_facilities?.label ?? [])
  }
  return {
    ok: true,
    data: {
      ratePaisePerKm: rider.data?.rate_paise_per_km ?? null,
      vehicleNumber:
        ambulance.data?.registration_number ??
        rider.data?.vehicle_number ??
        null,
      vehicleModel: ambulance.data?.model ?? rider.data?.vehicle_model ?? null,
      category: ambulance.data?.category ?? null,
      facilities,
    },
  }
}

export const updateRate = (paise: number) =>
  submitOnce(`rate:${paise}`, (key) =>
    callRpc<unknown>("update_driver_rate", {
      p_rate_paise_per_km: paise,
      p_idempotency_key: key,
    })
  )

// ---- Requests inbox ----------------------------------------------------------

export type Invitation = {
  /** The driver's own seat in the request (recipient id). */
  id: string
  /** Known once the driver has accepted; needed to withdraw. */
  responseId: string | null
  /** Coarse areas only: no exact address before the user picks this driver. */
  pickupArea: string
  destinationArea: string
  distanceKm: number
  ratePaisePerKm: number | null
  estimatedFarePaise: number | null
  expiresAt: number
  status: ResponseStatus
}

type IncomingRow = {
  recipient_id: string
  pickup_coarse_label: string
  destination_coarse_label: string
  distance_metres: number
  rate_paise_per_km: number | null
  estimated_fare_paise: number | null
  expires_at: string
  response_status: ResponseStatus
}

export async function listInvitations(): Promise<ApiResult<Invitation[]>> {
  const r = await callRpc<{ items: IncomingRow[] }>("list_incoming_requests", {
    p_page: 1,
    p_page_size: 50,
  })
  if (!r.ok) return r
  const answered = r.data.items
    .filter(
      (i) => i.response_status === "accepted" || i.response_status === "selected"
    )
    .map((i) => i.recipient_id)
  const responseIds = new Map<string, string>()
  if (answered.length > 0) {
    const own = await supabase
      .from("driver_responses")
      .select("id, recipient_id")
      .in("recipient_id", answered)
    if (own.error) return pgFailure(own.error)
    for (const row of own.data) responseIds.set(row.recipient_id, row.id)
  }
  return {
    ok: true,
    data: r.data.items.map((i) => ({
      id: i.recipient_id,
      responseId: responseIds.get(i.recipient_id) ?? null,
      pickupArea: i.pickup_coarse_label,
      destinationArea: i.destination_coarse_label,
      distanceKm: i.distance_metres / 1000,
      ratePaisePerKm: i.rate_paise_per_km,
      estimatedFarePaise: i.estimated_fare_paise,
      expiresAt: ms(i.expires_at),
      status: i.response_status,
    })),
  }
}

/** Accepts with the rate the driver saw; the server refuses if it changed. */
export const acceptInvitation = (id: string, ratePaisePerKm: number) =>
  submitOnce(`accept:${id}:${ratePaisePerKm}`, (key) =>
    callRpc<unknown>("accept_request", {
      p_recipient_id: id,
      p_expected_rate_paise_per_km: ratePaisePerKm,
      p_idempotency_key: key,
    })
  )

export const rejectInvitation = (id: string) =>
  submitOnce(`reject:${id}`, (key) =>
    callRpc<unknown>("reject_request", {
      p_recipient_id: id,
      p_idempotency_key: key,
    })
  )

export const withdrawResponse = (responseId: string) =>
  submitOnce(`withdraw:${responseId}`, (key) =>
    callRpc<unknown>("withdraw_response", {
      p_response_id: responseId,
      p_idempotency_key: key,
    })
  )

// ---- Calendar ----------------------------------------------------------------

/** Minutes from IST midnight; `end` can pass 1440 for a night shift. */
export type WorkWindow = { weekday: number; start: number; end: number }

export type DriverCalendar = {
  revision: number
  windows: WorkWindow[]
  blocks: { id: string; start: number; end: number; reason: string | null }[]
}

type CalendarRow = {
  schedule_revision: number
  rules: { weekday: number; start_minute: number; end_minute: number }[]
  exceptions: {
    id: string
    start_at: string
    end_at: string
    reason: string | null
  }[]
}

export async function getCalendar(
  from: number,
  to: number
): Promise<ApiResult<DriverCalendar>> {
  const r = await callRpc<CalendarRow>("get_driver_calendar", {
    p_from: new Date(from).toISOString(),
    p_to: new Date(to).toISOString(),
  })
  if (!r.ok) return r
  return {
    ok: true,
    data: {
      revision: r.data.schedule_revision,
      windows: r.data.rules.map((w) => ({
        weekday: w.weekday,
        start: w.start_minute,
        end: w.end_minute,
      })),
      blocks: r.data.exceptions.map((e) => ({
        id: e.id,
        start: ms(e.start_at),
        end: ms(e.end_at),
        reason: e.reason,
      })),
    },
  }
}

/** Replaces the whole weekly schedule. */
export const setSchedule = (windows: WorkWindow[], revision: number) =>
  callRpc<unknown>("set_driver_schedule", {
    p_weekly_windows: windows.map((w) => ({
      weekday: w.weekday,
      start_minute: w.start,
      end_minute: w.end,
    })),
    p_revision: revision,
  })

export const blockTime = (start: number, end: number, revision: number) =>
  callRpc<unknown>("block_driver_availability", {
    p_start_at: new Date(start).toISOString(),
    p_end_at: new Date(end).toISOString(),
    p_revision: revision,
  })

/**
 * Removes blocks one by one. Each removal moves the calendar to a new
 * revision, which the next one must send. Stops at the first failure.
 */
export async function unblockTime(
  blockIds: string[],
  revision: number
): Promise<ApiResult<null>> {
  let current = revision
  for (const id of blockIds) {
    const r = await callRpc<{ schedule_revision: number }>(
      "unblock_driver_availability",
      { p_exception_id: id, p_revision: current }
    )
    if (!r.ok) return r
    current = r.data.schedule_revision
  }
  return { ok: true, data: null }
}

// ---- Live journey ------------------------------------------------------------

export type JourneyStep = Extract<
  BookingStatus,
  "driver_en_route" | "arrived_at_pickup" | "in_progress" | "completed"
>

/** Next step of a journey. `collectedPaise` is required to finish a cash trip. */
export const moveJourney = (
  bookingId: string,
  next: JourneyStep,
  collectedPaise?: number
) =>
  submitOnce(`journey:${bookingId}:${next}:${collectedPaise ?? ""}`, (key) =>
    callFunction<unknown>(
      "update-ride-status",
      {
        booking_id: bookingId,
        next_status: next,
        ...(collectedPaise === undefined
          ? {}
          : { rider_reported_fare_paise: collectedPaise }),
      },
      key
    )
  )

export const requestFareChange = (
  bookingId: string,
  proposedPaise: number,
  reason: string
) =>
  submitOnce(`fare:${bookingId}:${proposedPaise}:${reason}`, (key) =>
    callFunction<unknown>(
      "request-fare-change",
      { booking_id: bookingId, proposed_fare_paise: proposedPaise, reason },
      key
    )
  )

export type GpsFix = {
  latitude: number
  longitude: number
  heading: number | null
  speed: number | null
  accuracy: number | null
}

/** Phones report "unknown" as a negative number; the server refuses those. */
const known = (n: number | null) => (n !== null && n >= 0 ? n : null)

export async function publishLocation(fix: GpsFix): Promise<ApiResult<number>> {
  const r = await callRpc<{ recommended_interval_seconds: number }>(
    "upsert_rider_location",
    {
      p_lat: fix.latitude,
      p_lng: fix.longitude,
      p_heading: known(fix.heading),
      p_speed_mps: known(fix.speed),
      p_accuracy_meters: known(fix.accuracy),
    }
  )
  return r.ok ? { ok: true, data: r.data.recommended_interval_seconds } : r
}
