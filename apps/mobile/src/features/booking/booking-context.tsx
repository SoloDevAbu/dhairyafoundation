import * as Location from "expo-location"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"

import type {
  AmbulanceRequest,
  Booking,
  DriverResponse,
  Place,
} from "@/features/booking/types"
import { YAVATMAL_CENTER } from "@/features/maps/geo"
import { useLoad } from "@/lib/use-load"
import type { ApiFailure, ApiResult } from "@/services/api"
import * as ambulance from "@/services/ambulance"

/**
 * Pickup, drop, and the signed-in person's requests and bookings
 * (docs/user-booking-flow.md). Everything about a request or booking comes
 * from the server; screens never change it on their own.
 */

export type Pickup = Place & { live: boolean }

const FALLBACK_PICKUP: Pickup = {
  id: "pickup",
  name: "Yavatmal (city centre)",
  detail: "Location is off",
  coords: YAVATMAL_CENTER,
  kind: "place",
  live: false,
}

async function detectPickup(): Promise<Pickup> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync()
    if (status !== "granted") return FALLBACK_PICKUP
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
    return FALLBACK_PICKUP
  }
}

type Value = {
  pickup: Pickup | null
  locating: boolean
  locate: () => Promise<void>
  setManualCity: (city: string) => Promise<void>
  setPickup: (place: Place) => void
  destination: Place | null
  setDestination: (place: Place | null) => void
  /** City serving the pickup; null while checking or when `cityError` is set. */
  city: ambulance.ServiceCity | null
  cityError: ApiFailure | null
  /** false = the NGO has not opened app requests; null = not known yet. */
  intakeOpen: boolean | null
  requests: AmbulanceRequest[]
  activeRequest: AmbulanceRequest | null
  bookings: Booking[]
  liveBooking: Booking | null
  /** First load of requests and bookings. */
  loading: boolean
  /** Last refresh failed (older data may still be shown). */
  error: ApiFailure | null
  refresh: () => Promise<void>
  createRequest: () => Promise<ApiResult<string>>
}

const BookingContext = createContext<Value | null>(null)

const isLive = (b: Booking) =>
  b.status === "driver_en_route" ||
  b.status === "arrived_at_pickup" ||
  b.status === "in_progress"

/** Refresh quickly only while something can change any moment. */
const BUSY_POLL_MS = 8_000
const IDLE_POLL_MS = 60_000

export function BookingProvider({ children }: { children: ReactNode }) {
  const [pickup, setPickupState] = useState<Pickup | null>(null)
  const [locating, setLocating] = useState(true)
  const [destination, setDestination] = useState<Place | null>(null)
  const [busy, setBusy] = useState(false)

  const locate = useCallback(async () => {
    setLocating(true)
    setPickupState(await detectPickup())
    setLocating(false)
  }, [])

  const setManualCity = useCallback(async (name: string) => {
    let coords = YAVATMAL_CENTER
    let found = false
    try {
      const [hit] = await Location.geocodeAsync(`${name}, Maharashtra, India`)
      if (hit) {
        coords = { latitude: hit.latitude, longitude: hit.longitude }
        found = true
      }
    } catch {
      // Phone could not look it up: keep the default and say so.
    }
    setPickupState(
      found
        ? {
            id: "pickup",
            name: `${name} (city centre)`,
            detail: "Typed city",
            coords,
            kind: "place",
            live: false,
          }
        : FALLBACK_PICKUP
    )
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

  // Read `coords` here, not inside the callback: React Compiler checks what a
  // callback uses during render, when `pickup` can still be null.
  const pickupAt = pickup?.coords ?? null
  const cityLoad = useLoad(
    pickupAt ? `${pickupAt.latitude},${pickupAt.longitude}` : null,
    () => ambulance.resolveCity(pickupAt!)
  )
  const intake = useLoad("intake", ambulance.isIntakeOpen)
  const mine = useLoad(
    "mine",
    async (): Promise<
      ApiResult<{ requests: AmbulanceRequest[]; bookings: Booking[] }>
    > => {
      const [requests, bookings] = await Promise.all([
        ambulance.listMyRequests(),
        ambulance.listBookings("patient"),
      ])
      if (!requests.ok) return requests
      if (!bookings.ok) return bookings
      return {
        ok: true,
        data: { requests: requests.data, bookings: bookings.data },
      }
    },
    busy ? BUSY_POLL_MS : IDLE_POLL_MS
  )

  const requests = useMemo(() => mine.data?.requests ?? [], [mine.data])
  const bookings = useMemo(() => mine.data?.bookings ?? [], [mine.data])
  const activeRequest =
    requests.find((r) => r.status === "collecting") ?? null
  const liveBooking = bookings.find(isLive) ?? null

  const shouldBeBusy = !!activeRequest || !!liveBooking
  useEffect(() => setBusy(shouldBeBusy), [shouldBeBusy])

  const { reload: refresh } = mine

  const createRequest = useCallback(async (): Promise<ApiResult<string>> => {
    if (!pickup || !destination) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: "Choose a pickup and a drop first.",
      }
    }
    const result = await ambulance.createRequest(pickup, destination)
    if (result.ok) {
      setDestination(null)
      await refresh()
    }
    return result
  }, [pickup, destination, refresh])

  const value = useMemo<Value>(
    () => ({
      pickup,
      locating,
      locate,
      setManualCity,
      setPickup,
      destination,
      setDestination,
      city: cityLoad.data,
      cityError: cityLoad.error,
      intakeOpen: intake.data,
      requests,
      activeRequest,
      bookings,
      liveBooking,
      loading: mine.loading,
      error: mine.error,
      refresh,
      createRequest,
    }),
    [
      pickup,
      locating,
      locate,
      setManualCity,
      setPickup,
      destination,
      cityLoad.data,
      cityLoad.error,
      intake.data,
      requests,
      activeRequest,
      bookings,
      liveBooking,
      mine.loading,
      mine.error,
      refresh,
      createRequest,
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

export type SortKey = "earliest" | "price" | "rating"

/** Accepted drivers in the order the user picked. */
export function sortResponses(list: DriverResponse[], sort: SortKey) {
  return [...list].sort((a, b) => {
    if (sort === "price" && a.estimatedFarePaise !== b.estimatedFarePaise) {
      return a.estimatedFarePaise - b.estimatedFarePaise
    }
    if (sort === "rating") {
      // Unrated drivers last (docs/user-booking-flow.md).
      const ra = a.averageRating ?? -1
      const rb = b.averageRating ?? -1
      if (ra !== rb) return rb - ra
    }
    if (a.respondedAt !== b.respondedAt) return a.respondedAt - b.respondedAt
    return a.responseId.localeCompare(b.responseId)
  })
}
