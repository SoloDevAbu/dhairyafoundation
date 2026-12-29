import type {
  V2AmbulanceProfile,
  V2AmbulanceRequestRecord,
  V2AvailableSlotsResult,
  V2ComparisonCard,
  V2LiveLocationResult,
  V2RequestResponsesResult,
} from "@workspace/shared/schemas"

import type {
  AmbulanceCategory,
  AmbulanceRequest,
  Booking,
  BookingExtras,
  BookingStatus,
  DriverCard,
  DriverResponse,
  LiveLocation,
  PaymentMethod,
  Place,
  RequestStatus,
  Slot,
} from "@/features/booking/types"
import type { LatLng } from "@/features/maps/geo"
import {
  type ApiResult,
  callFunction,
  callRpc,
  pgFailure,
  submitOnce,
} from "@/services/api"
import { supabase } from "@/services/supabase"

/**
 * Ambulance V2 for the person booking (docs/api-contracts.md): request → every
 * driver in the pickup city → compare → pick a driver and time → trip → rating.
 * The server decides city, distance, quotes, free times and every status.
 */

const map = <A, B>(r: ApiResult<A>, fn: (a: A) => B): ApiResult<B> =>
  r.ok ? { ok: true, data: fn(r.data) } : r

const ms = (iso: string) => Date.parse(iso)

/** "Name, rest of the address" → the two lines the screens show. */
function place(id: string, address: string, lat: number, lng: number): Place {
  const [name, ...rest] = address.split(",").map((s) => s.trim())
  return {
    id,
    name: name || address,
    detail: rest.filter(Boolean).join(", "),
    coords: { latitude: lat, longitude: lng },
    kind: "place",
  }
}

const addressOf = (p: Place) =>
  [p.name, p.detail].filter(Boolean).join(", ").slice(0, 500)

const point = (p: Place) => ({
  lat: p.coords.latitude,
  lng: p.coords.longitude,
  address: addressOf(p),
})

// ---- Before the request ------------------------------------------------------

export type ServiceCity = { id: string; label: string }

/** The one active city that serves this pickup (UNSUPPORTED_PICKUP when none). */
export function resolveCity(at: LatLng): Promise<ApiResult<ServiceCity>> {
  return callRpc<ServiceCity>("resolve_service_city", {
    p_pickup_lat: at.latitude,
    p_pickup_lng: at.longitude,
  })
}

/** Whether new app requests are open (`intake_mode = v2`, set by the NGO). */
export async function isIntakeOpen(): Promise<ApiResult<boolean>> {
  const { data, error } = await supabase
    .from("public_service_settings")
    .select("intake_mode")
    .maybeSingle()
  if (error) return pgFailure(error)
  return { ok: true, data: data?.intake_mode === "v2" }
}

// ---- Requests ----------------------------------------------------------------

const requestStatus = (s: V2AmbulanceRequestRecord["status"]): RequestStatus =>
  s === "created" || s === "broadcasting" ? "collecting" : s

function toRequest(r: V2AmbulanceRequestRecord): AmbulanceRequest {
  return {
    id: r.id,
    status: requestStatus(r.status),
    createdAt: ms(r.created_at),
    expiresAt: ms(r.expires_at),
    pickup: place("pickup", r.pickup_address, r.pickup_lat, r.pickup_lng),
    destination: place(
      "destination",
      r.destination_address,
      r.destination_lat,
      r.destination_lng
    ),
    cityName: r.city_label ?? "your city",
    distanceKm: r.distance_metres / 1000,
    recipients: r.recipient_count ?? 0,
    accepted: r.accepted_count ?? 0,
    bookingId: r.booking_id ?? null,
  }
}

export async function listMyRequests(): Promise<ApiResult<AmbulanceRequest[]>> {
  const result = await callRpc<{ items: V2AmbulanceRequestRecord[] }>(
    "get_my_requests",
    { p_page: 1, p_page_size: 20 }
  )
  return map(result, (d) => d.items.map(toRequest))
}

/** Sends one request to every eligible driver in the pickup city. Returns its id. */
export async function createRequest(
  pickup: Place,
  destination: Place
): Promise<ApiResult<string>> {
  const body = { pickup: point(pickup), destination: point(destination) }
  const result = await submitOnce(`request:${JSON.stringify(body)}`, (key) =>
    callFunction<{ request: { id: string } }>(
      "create-ambulance-request",
      body,
      key
    )
  )
  return map(result, (d) => d.request.id)
}

export const cancelRequest = (id: string) =>
  submitOnce(`cancel-request:${id}`, (key) =>
    callRpc<unknown>("cancel_ambulance_request", {
      p_request_id: id,
      p_idempotency_key: key,
    })
  )

// ---- Comparing drivers -------------------------------------------------------

function toResponse(c: V2ComparisonCard | V2AmbulanceProfile): DriverResponse {
  return {
    responseId: c.response_id,
    respondedAt: c.accepted_at ? ms(c.accepted_at) : 0,
    expiresAt: ms(c.expires_at),
    name: c.driver_name,
    photoUrl: c.driver_photo_url,
    ambulancePhotoUrl: c.ambulance_photo_url,
    verified: c.verified,
    category: c.category,
    facilities: c.facilities,
    averageRating: c.average_rating,
    reviewCount: c.review_count,
    ratePaisePerKm: c.rate_paise_per_km,
    estimatedFarePaise: c.estimated_fare_paise,
  }
}

export async function getResponses(
  requestId: string
): Promise<ApiResult<DriverResponse[]>> {
  const result = await callFunction<V2RequestResponsesResult>(
    "get-request-responses",
    { request_id: requestId }
  )
  return map(result, (d) => d.items.map(toResponse))
}

export async function getDriverCard(
  responseId: string
): Promise<ApiResult<DriverCard>> {
  const result = await callFunction<V2AmbulanceProfile>("get-ambulance-profile", {
    response_id: responseId,
  })
  return map(result, (d) => ({
    ...toResponse(d),
    requestId: d.request_id,
    vehicleModel: d.ambulance_model,
    distanceKm: d.distance_metres / 1000,
  }))
}

/** Free start times of the chosen driver (`bookingId` when changing the time). */
export async function getSlots(
  responseId: string,
  bookingId?: string
): Promise<ApiResult<Slot[]>> {
  const result = await callRpc<V2AvailableSlotsResult>("get_available_slots", {
    p_response_id: responseId,
    ...(bookingId ? { p_booking_id: bookingId } : {}),
  })
  return map(result, (d) =>
    d.slots.map((s) => ({
      start: ms(s.start_at),
      end: ms(s.expected_end_at),
      startAt: s.start_at,
    }))
  )
}

// ---- Bookings ----------------------------------------------------------------

/** One `get_my_bookings` item (old and V2 bookings share the shape). */
export type BookingRow = {
  id: string
  booking_code: string
  user_id: string
  assigned_rider_id: string | null
  selected_response_id: string | null
  dispatch_mode: string
  status: string
  payment_method: PaymentMethod
  ride_payment_status: string | null
  scheduled_start_at: string | null
  expected_end_at: string | null
  schedule_revision: number | null
  estimated_distance_meters: number | null
  per_km_rate_paise_snapshot: number | null
  estimated_fare_paise: number | null
  agreed_fare_paise: number | null
  commission_amount_paise: number | null
  pickup_lat: number
  pickup_lng: number
  pickup_address: string
  destination_lat: number
  destination_lng: number
  destination_address: string
  cancellation_reason: string | null
  owner_name: string | null
  owner_phone: string | null
  driver_name: string | null
  driver_phone: string | null
  ambulance_model: string | null
  ambulance_registration_number: string | null
  ambulance_category: AmbulanceCategory | null
  created_at: string
  updated_at: string
}

/** Old bookings (before V2) use other status names. */
const OLD_STATUS: Record<string, BookingStatus> = {
  accepted: "driver_en_route",
  no_rider_available: "cancelled",
  cancelled_by_user: "cancelled",
  cancelled_by_rider: "cancelled",
  cancelled_by_admin: "cancelled",
  expired: "cancelled",
}

function toBooking(r: BookingRow): Booking {
  const start = ms(r.scheduled_start_at ?? r.created_at)
  return {
    id: r.id,
    code: r.booking_code,
    responseId: r.selected_response_id,
    status: OLD_STATUS[r.status] ?? (r.status as BookingStatus),
    scheduledStart: start,
    expectedEnd: r.expected_end_at ? ms(r.expected_end_at) : start,
    revision: r.schedule_revision ?? 1,
    pickup: place("pickup", r.pickup_address, r.pickup_lat, r.pickup_lng),
    destination: place(
      "destination",
      r.destination_address,
      r.destination_lat,
      r.destination_lng
    ),
    distanceKm: (r.estimated_distance_meters ?? 0) / 1000,
    driver: {
      name: r.driver_name ?? "Driver",
      phone: r.driver_phone,
      category: r.ambulance_category,
      vehicleModel: r.ambulance_model ?? "Ambulance",
      vehicleNumber: r.ambulance_registration_number ?? "—",
    },
    patient: { name: r.owner_name ?? "Patient", phone: r.owner_phone },
    farePaise: r.agreed_fare_paise ?? r.estimated_fare_paise ?? 0,
    ratePaisePerKm: r.per_km_rate_paise_snapshot ?? 0,
    commissionPaise: r.commission_amount_paise ?? 0,
    paymentMethod: r.payment_method,
    paidOnline: r.ride_payment_status === "captured",
    cancelReason: r.cancellation_reason,
    updatedAt: ms(r.updated_at),
  }
}

/**
 * Latest bookings of the signed-in person. One account can be both a patient
 * and a driver, so `as` keeps the two lists apart.
 */
export async function listBookings(
  as: "patient" | "driver"
): Promise<ApiResult<Booking[]>> {
  const { data: auth } = await supabase.auth.getSession()
  const me = auth.session?.user.id
  const result = await callRpc<{ items: BookingRow[] }>("get_my_bookings", {
    p_page: 1,
    p_page_size: 100,
  })
  return map(result, (d) =>
    d.items
      .filter((r) => (as === "patient" ? r.user_id === me : r.user_id !== me))
      // Old requests still searching have no driver yet: the helpline handles them.
      .filter((r) => r.status !== "requested" && r.status !== "offering")
      .map(toBooking)
  )
}

/** Books the chosen driver at the chosen time. Returns the booking id. */
export async function confirmBooking(input: {
  requestId: string
  responseId: string
  startAt: string
  payment: PaymentMethod
}): Promise<ApiResult<string>> {
  const result = await submitOnce(`confirm:${JSON.stringify(input)}`, (key) =>
    callRpc<{ booking: { id: string } }>("confirm_selected_booking", {
      p_request_id: input.requestId,
      p_response_id: input.responseId,
      p_start_at: input.startAt,
      p_payment_method: input.payment,
      p_idempotency_key: key,
    })
  )
  return map(result, (d) => d.booking.id)
}

export const rescheduleBooking = (b: Booking, startAt: string) =>
  submitOnce(`reschedule:${b.id}:${b.revision}:${startAt}`, (key) =>
    callRpc<unknown>("reschedule_booking", {
      p_booking_id: b.id,
      p_start_at: startAt,
      p_revision: b.revision,
      p_idempotency_key: key,
    })
  )

export const cancelBooking = (id: string, reason: string) =>
  submitOnce(`cancel-booking:${id}:${reason}`, (key) =>
    callFunction<unknown>("cancel-booking", { booking_id: id, reason }, key)
  )

// ---- Trip and after ----------------------------------------------------------

export async function getLiveLocation(
  bookingId: string
): Promise<ApiResult<LiveLocation>> {
  const result = await callRpc<V2LiveLocationResult>("get_live_location", {
    p_booking_id: bookingId,
  })
  return map(result, (d) => ({
    active: d.tracking_active,
    position:
      d.latitude !== null && d.longitude !== null
        ? { latitude: d.latitude, longitude: d.longitude }
        : null,
    heading: d.heading ?? 0,
    updatedAt: d.updated_at ? ms(d.updated_at) : null,
    stale: d.is_stale ?? false,
  }))
}

export async function getBookingExtras(
  bookingId: string
): Promise<ApiResult<BookingExtras>> {
  const [booking, feedback, change] = await Promise.all([
    supabase
      .from("bookings")
      .select("user_confirmed_fare_paise")
      .eq("id", bookingId)
      .maybeSingle(),
    supabase
      .from("ride_feedback")
      .select("rating")
      .eq("booking_id", bookingId)
      .maybeSingle(),
    supabase
      .from("fare_change_requests")
      .select("id, proposed_fare_paise, reason")
      .eq("booking_id", bookingId)
      .eq("status", "pending")
      .maybeSingle(),
  ])
  const error = booking.error ?? feedback.error ?? change.error
  if (error) return pgFailure(error)
  return {
    ok: true,
    data: {
      confirmedFarePaise: booking.data?.user_confirmed_fare_paise ?? null,
      rating: feedback.data?.rating ?? null,
      fareChange: change.data
        ? {
            id: change.data.id,
            proposedPaise: change.data.proposed_fare_paise,
            reason: change.data.reason,
          }
        : null,
    },
  }
}

export const respondFareChange = (
  requestId: string,
  decision: "approved" | "rejected"
) =>
  callFunction<unknown>("respond-fare-change", {
    request_id: requestId,
    decision,
  })

/** What the passenger says they paid; a mismatch is flagged for the NGO. */
export const confirmFare = (bookingId: string, paise: number) =>
  callRpc<unknown>("submit_user_fare_confirmation", {
    p_booking_id: bookingId,
    p_confirmed_fare_paise: paise,
  })

export const submitFeedback = (
  bookingId: string,
  rating: number,
  comment: string
) =>
  callRpc<unknown>("submit_ride_feedback", {
    p_booking_id: bookingId,
    p_rating: rating,
    ...(comment.trim() ? { p_comment: comment.trim() } : {}),
  })
