import * as Location from "expo-location"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { resolveServiceCity } from "@/features/booking/catalog"
import { estimateFarePaise } from "@/features/booking/fare"
import {
  driverBusyBlocks,
  driversForCity,
} from "@/features/booking/mock-drivers"
import type {
  AmbulanceRequest,
  Booking,
  DriverProfile,
  DriverResponse,
  PaymentMethod,
  Place,
  Slot,
} from "@/features/booking/types"
import { type LatLng, YAVATMAL_CENTER } from "@/features/maps/geo"
import { getRoute, type Route } from "@/features/maps/routing"

/**
 * Ambulance V2 booking state for the mock UI (docs/user-booking-flow.md):
 * request → every eligible driver in the pickup city → drivers accept with
 * their own ₹/km → the user compares, picks one and a free time → confirmed.
 * Replaced by the Phase 15–18 RPCs + Realtime once the backend exists.
 */

export type Pickup = Place & { live: boolean }

/** How long a request collects responses (configurable server setting in V2). */
const RESPONSE_WINDOW_MS = 15 * 60_000
/** Demo speed: a live leg takes about this long on screen. */
const LEG_DEMO_SECONDS = 70
/** Demo: driver taps "Start trip" this long after arriving. */
const START_TRIP_AFTER_MS = 6000

export type BookingError =
  | "UNSUPPORTED_PICKUP"
  | "REQUEST_ALREADY_OPEN"
  | "REQUEST_CLOSED"
  | "RESPONSE_UNAVAILABLE"
  | "SLOT_UNAVAILABLE"

export const BOOKING_ERROR_TEXT: Record<BookingError, string> = {
  UNSUPPORTED_PICKUP:
    "We do not serve this pickup area yet. Call the NGO helpline and we will help you.",
  REQUEST_ALREADY_OPEN:
    "You already have an open request. Finish or cancel it first.",
  REQUEST_CLOSED: "This request is closed. Start a new request.",
  RESPONSE_UNAVAILABLE:
    "This driver is no longer available. Choose another driver.",
  SLOT_UNAVAILABLE:
    "That time was just taken. Please choose another time for this driver.",
}

type Result<T> = { ok: true; value: T } | { ok: false; error: BookingError }

async function detectPickup(): Promise<Pickup> {
  const fallback: Pickup = {
    id: "pickup",
    name: "Yavatmal (city centre)",
    detail: "Location is off",
    coords: YAVATMAL_CENTER,
    kind: "place",
    live: false,
  }
  try {
    const { status } = await Location.getForegroundPermissionsAsync()
    if (status !== "granted") return fallback
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    })
    const coords = {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
    }
    let name = "Your current location"
    let detail = ""
    try {
      const [a] = await Location.reverseGeocodeAsync(coords)
      name = a?.name ?? a?.street ?? name
      detail = [a?.district, a?.city].filter(Boolean).join(", ")
    } catch {
      // Address is optional.
    }
    return { id: "pickup", name, detail, coords, kind: "place", live: true }
  } catch {
    return fallback
  }
}

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const bookingCode = () =>
  `DF-${Math.floor(100000 + Math.random() * 900000)}`

type Value = {
  pickup: Pickup | null
  locating: boolean
  locate: () => Promise<void>
  setManualCity: (city: string) => void
  setPickup: (place: Place) => void
  destination: Place | null
  setDestination: (place: Place | null) => void
  /** Drivers who serve the current pickup city (home map preview). */
  cityDrivers: DriverProfile[]
  requests: AmbulanceRequest[]
  activeRequest: AmbulanceRequest | null
  bookings: Booking[]
  liveBooking: Booking | null
  createRequest: (route: Route) => Result<string>
  cancelRequest: (id: string) => void
  busyFor: (driver: DriverProfile, exceptBookingId?: string) => Slot[]
  confirmBooking: (
    requestId: string,
    responseId: string,
    slot: Slot,
    payment: PaymentMethod
  ) => Result<string>
  rescheduleBooking: (id: string, slot: Slot) => Result<string>
  cancelBooking: (id: string, reason: string) => void
  /** Demo only: the driver leaves for the pickup (starts live tracking). */
  simulateDeparture: (id: string) => void
  markPaid: (id: string) => void
  markRated: (id: string) => void
}

const BookingContext = createContext<Value | null>(null)

const isLive = (b: Booking) =>
  b.status === "driver_en_route" ||
  b.status === "arrived_at_pickup" ||
  b.status === "in_progress"

export function BookingProvider({ children }: { children: ReactNode }) {
  const [pickup, setPickupState] = useState<Pickup | null>(null)
  const [locating, setLocating] = useState(true)
  const [destination, setDestination] = useState<Place | null>(null)
  const [requests, setRequests] = useState<AmbulanceRequest[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const bookingsRef = useRef(bookings)
  bookingsRef.current = bookings

  const locate = useCallback(async () => {
    setLocating(true)
    setPickupState(await detectPickup())
    setLocating(false)
  }, [])

  const setManualCity = useCallback((city: string) => {
    setPickupState({
      id: "pickup",
      name: `${city} (city centre)`,
      detail: "Typed city",
      coords: YAVATMAL_CENTER,
      kind: "place",
      live: false,
    })
    setLocating(false)
  }, [])

  const setPickup = useCallback((place: Place) => {
    setPickupState({ ...place, id: "pickup", live: false })
  }, [])

  useEffect(() => {
    let alive = true
    detectPickup().then((p) => {
      if (!alive) return
      setPickupState(p)
      setLocating(false)
    })
    return () => {
      alive = false
    }
  }, [])

  const city = pickup ? resolveServiceCity(pickup.coords) : null
  const cityDrivers = useMemo(() => (city ? driversForCity(city) : []), [city])

  const activeRequest =
    requests.find((r) => r.status === "collecting") ?? null
  const liveBooking = bookings.find(isLive) ?? null

  // ---- Request simulation: drivers answer over time, deadline closes it.
  useEffect(() => {
    if (!requests.some((r) => r.status === "collecting")) return
    const t = setInterval(() => {
      const now = Date.now()
      setRequests((list) =>
        list.map((r) => {
          if (r.status !== "collecting") return r
          if (now >= r.expiresAt) {
            return {
              ...r,
              status: "expired",
              responses: r.responses.map((x) =>
                x.status === "pending" || x.status === "accepted"
                  ? { ...x, status: "expired" }
                  : x
              ),
            }
          }
          let changed = false
          const responses = r.responses.map((x): DriverResponse => {
            if (x.status !== "pending") return x
            const due = r.createdAt + x.driver.answerAfterSec * 1000
            if (now < due || x.driver.answer === "ignore") return x
            changed = true
            return {
              ...x,
              status: x.driver.answer === "accept" ? "accepted" : "rejected",
              respondedAt: now,
            }
          })
          if (!changed) return r
          const open = responses.some(
            (x) => x.status === "pending" || x.status === "accepted"
          )
          return {
            ...r,
            responses,
            rejected: responses.filter((x) => x.status === "rejected").length,
            status: open ? "collecting" : "no_drivers_available",
          }
        })
      )
    }, 1000)
    return () => clearInterval(t)
  }, [requests])

  const createRequest = useCallback(
    (route: Route): Result<string> => {
      if (!pickup || !destination) return { ok: false, error: "REQUEST_CLOSED" }
      const c = resolveServiceCity(pickup.coords)
      if (!c) return { ok: false, error: "UNSUPPORTED_PICKUP" }
      if (requests.some((r) => r.status === "collecting")) {
        return { ok: false, error: "REQUEST_ALREADY_OPEN" }
      }
      const now = Date.now()
      const drivers = driversForCity(c)
      const request: AmbulanceRequest = {
        id: uid("req"),
        status: drivers.length ? "collecting" : "no_drivers_available",
        createdAt: now,
        expiresAt: now + RESPONSE_WINDOW_MS,
        pickup,
        destination,
        city: c,
        distanceKm: route.distanceKm,
        durationMin: route.durationMin,
        route: route.path,
        recipients: drivers.length,
        rejected: 0,
        responses: drivers.map((driver) => ({
          responseId: uid("resp"),
          status: "pending",
          respondedAt: 0,
          driver,
          ratePaisePerKm: driver.ratePaisePerKm,
          estimatedFarePaise: estimateFarePaise(
            route.distanceKm,
            driver.ratePaisePerKm
          ),
        })),
      }
      setRequests((list) => [request, ...list])
      return { ok: true, value: request.id }
    },
    [pickup, destination, requests]
  )

  const cancelRequest = useCallback((id: string) => {
    setRequests((list) =>
      list.map((r) =>
        r.id === id && r.status === "collecting"
          ? {
              ...r,
              status: "cancelled",
              responses: r.responses.map((x) =>
                x.status === "pending" || x.status === "accepted"
                  ? { ...x, status: "expired" }
                  : x
              ),
            }
          : r
      )
    )
  }, [])

  const busyFor = useCallback(
    (driver: DriverProfile, exceptBookingId?: string): Slot[] => [
      ...driverBusyBlocks(driver),
      ...bookingsRef.current
        .filter(
          (b) =>
            b.driver.riderId === driver.riderId &&
            b.id !== exceptBookingId &&
            b.status !== "cancelled" &&
            b.status !== "no_show"
        )
        .map((b) => ({ start: b.scheduledStart, end: b.expectedEnd })),
    ],
    []
  )

  const clashes = (slot: Slot, busy: Slot[]) =>
    busy.some((b) => slot.start < b.end && b.start < slot.end)

  const confirmBooking = useCallback(
    (
      requestId: string,
      responseId: string,
      slot: Slot,
      payment: PaymentMethod
    ): Result<string> => {
      const request = requests.find((r) => r.id === requestId)
      if (!request || request.status !== "collecting" || Date.now() >= request.expiresAt) {
        return { ok: false, error: "REQUEST_CLOSED" }
      }
      const response = request.responses.find((x) => x.responseId === responseId)
      if (!response || response.status !== "accepted") {
        return { ok: false, error: "RESPONSE_UNAVAILABLE" }
      }
      if (clashes(slot, busyFor(response.driver)) || slot.start <= Date.now()) {
        return { ok: false, error: "SLOT_UNAVAILABLE" }
      }
      const now = Date.now()
      const booking: Booking = {
        id: uid("bkg"),
        code: bookingCode(),
        requestId,
        responseId,
        status: "confirmed",
        scheduledStart: slot.start,
        expectedEnd: slot.end,
        revision: 1,
        pickup: request.pickup,
        destination: request.destination,
        distanceKm: request.distanceKm,
        durationMin: request.durationMin,
        route: request.route,
        driver: response.driver,
        agreedFarePaise: response.estimatedFarePaise,
        ratePaisePerKm: response.ratePaisePerKm,
        paymentMethod: payment,
        paid: false,
        rated: false,
        events: [
          { at: request.createdAt, label: `Request sent to ${request.recipients} drivers` },
          { at: response.respondedAt, label: `${response.driver.name} accepted` },
          { at: now, label: "Booking confirmed" },
        ],
        progress: 0,
      }
      setBookings((list) => [booking, ...list])
      setRequests((list) =>
        list.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: "confirmed",
                bookingId: booking.id,
                responses: r.responses.map((x) =>
                  x.responseId === responseId
                    ? { ...x, status: "selected" }
                    : x.status === "accepted"
                      ? { ...x, status: "not_selected" }
                      : x.status === "pending"
                        ? { ...x, status: "expired" }
                        : x
                ),
              }
            : r
        )
      )
      setDestination(null)
      return { ok: true, value: booking.id }
    },
    [requests, busyFor]
  )

  const rescheduleBooking = useCallback(
    (id: string, slot: Slot): Result<string> => {
      const b = bookingsRef.current.find((x) => x.id === id)
      if (!b || b.status !== "confirmed") return { ok: false, error: "REQUEST_CLOSED" }
      if (clashes(slot, busyFor(b.driver, id)) || slot.start <= Date.now()) {
        return { ok: false, error: "SLOT_UNAVAILABLE" }
      }
      setBookings((list) =>
        list.map((x) =>
          x.id === id
            ? {
                ...x,
                scheduledStart: slot.start,
                expectedEnd: slot.end,
                revision: x.revision + 1,
                events: [...x.events, { at: Date.now(), label: "Time changed" }],
              }
            : x
        )
      )
      return { ok: true, value: id }
    },
    [busyFor]
  )

  const cancelBooking = useCallback((id: string, reason: string) => {
    setBookings((list) =>
      list.map((x) =>
        x.id === id
          ? {
              ...x,
              status: "cancelled",
              cancelReason: reason,
              cancelledBy: "user",
              leg: undefined,
              events: [...x.events, { at: Date.now(), label: `Cancelled: ${reason}` }],
            }
          : x
      )
    )
  }, [])

  const patch = (id: string, fn: (b: Booking) => Booking) =>
    setBookings((list) => list.map((x) => (x.id === id ? fn(x) : x)))

  const simulateDeparture = useCallback((id: string) => {
    const b = bookingsRef.current.find((x) => x.id === id)
    if (!b || b.status !== "confirmed") return
    getRoute(b.driver.base, b.pickup.coords).then((leg) => {
      patch(id, (x) =>
        x.status === "confirmed"
          ? {
              ...x,
              status: "driver_en_route",
              leg: leg.path,
              legKm: leg.distanceKm,
              progress: 0,
              events: [...x.events, { at: Date.now(), label: "Driver left for pickup" }],
            }
          : x
      )
    })
  }, [])

  // ---- Journey simulation: move along the leg, then arrive / start / complete.
  const hasMoving = bookings.some(
    (b) => b.status === "driver_en_route" || b.status === "in_progress"
  )
  useEffect(() => {
    if (!hasMoving) return
    const t = setInterval(() => {
      setBookings((list) =>
        list.map((b) => {
          if (b.status !== "driver_en_route" && b.status !== "in_progress") return b
          const progress = Math.min(1, b.progress + 1 / LEG_DEMO_SECONDS)
          if (progress < 1) return { ...b, progress }
          if (b.status === "driver_en_route") {
            return {
              ...b,
              progress: 1,
              status: "arrived_at_pickup",
              events: [...b.events, { at: Date.now(), label: "Driver arrived at pickup" }],
            }
          }
          return {
            ...b,
            progress: 1,
            status: "completed",
            leg: undefined,
            events: [...b.events, { at: Date.now(), label: "Trip completed" }],
          }
        })
      )
    }, 1000)
    return () => clearInterval(t)
  }, [hasMoving])

  // Driver starts the trip a few seconds after arriving (demo).
  const arrivedId = bookings.find((b) => b.status === "arrived_at_pickup")?.id
  useEffect(() => {
    if (!arrivedId) return
    const t = setTimeout(() => {
      patch(arrivedId, (x) =>
        x.status === "arrived_at_pickup"
          ? {
              ...x,
              status: "in_progress",
              leg: x.route,
              legKm: x.distanceKm,
              progress: 0,
              events: [...x.events, { at: Date.now(), label: "Trip started" }],
            }
          : x
      )
    }, START_TRIP_AFTER_MS)
    return () => clearTimeout(t)
  }, [arrivedId])

  const markPaid = useCallback((id: string) => {
    patch(id, (x) => ({ ...x, paid: true }))
  }, [])
  const markRated = useCallback((id: string) => {
    patch(id, (x) => ({ ...x, rated: true }))
  }, [])

  const value = useMemo<Value>(
    () => ({
      pickup,
      locating,
      locate,
      setManualCity,
      setPickup,
      destination,
      setDestination,
      cityDrivers,
      requests,
      activeRequest,
      bookings,
      liveBooking,
      createRequest,
      cancelRequest,
      busyFor,
      confirmBooking,
      rescheduleBooking,
      cancelBooking,
      simulateDeparture,
      markPaid,
      markRated,
    }),
    [
      pickup,
      locating,
      locate,
      setManualCity,
      setPickup,
      destination,
      cityDrivers,
      requests,
      activeRequest,
      bookings,
      liveBooking,
      createRequest,
      cancelRequest,
      busyFor,
      confirmBooking,
      rescheduleBooking,
      cancelBooking,
      simulateDeparture,
      markPaid,
      markRated,
    ]
  )

  return (
    <BookingContext.Provider value={value}>{children}</BookingContext.Provider>
  )
}

export function useBooking() {
  const ctx = useContext(BookingContext)
  if (!ctx) throw new Error("useBooking must be used inside <BookingProvider>")
  return ctx
}

/** Accepted responses still open for selection, sorted for the comparison list. */
export type SortKey = "earliest" | "price" | "rating"

export function sortResponses(list: DriverResponse[], sort: SortKey) {
  const copy = [...list]
  copy.sort((a, b) => {
    if (sort === "price" && a.estimatedFarePaise !== b.estimatedFarePaise) {
      return a.estimatedFarePaise - b.estimatedFarePaise
    }
    if (sort === "rating") {
      // Unrated drivers last (docs/user-booking-flow.md).
      const ra = a.driver.averageRating ?? -1
      const rb = b.driver.averageRating ?? -1
      if (ra !== rb) return rb - ra
    }
    if (a.respondedAt !== b.respondedAt) return a.respondedAt - b.respondedAt
    return a.responseId.localeCompare(b.responseId)
  })
  return copy
}

export const pickupPoint = (p: Pickup | null): LatLng | null => p?.coords ?? null
