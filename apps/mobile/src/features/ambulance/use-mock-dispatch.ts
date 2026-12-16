import { useCallback, useEffect, useRef, useState } from "react"

import {
  curvePath,
  distanceKm,
  type LatLng,
  lerp,
  MATCH_RADIUS_KM,
  offset,
  pathKm,
} from "@/features/ambulance/geo"
import {
  type Ambulance,
  MOCK_DESTINATION,
  MOCK_DESTINATION_COORDS,
} from "@/features/ambulance/mock-ambulances"

/** Drivers offered the booking at once (one "wave"). */
const WAVE_SIZE = 2
/** How long each wave of offers stays open before moving on (ms). */
const OFFER_WINDOW_MS = 3000
/** Chance a driver accepts an offer in the mock. */
const ACCEPT_CHANCE = 0.6
/** Mock trip is sped up: the driver reaches the user in about this long (ms). */
const DRIVE_MS = 25_000
/** Mock: the driver enters the user's OTP this long after arriving (ms). */
const OTP_ENTRY_MS = 8000
/** Mock: pickup → hospital drive is sped up to about this long (ms). */
const HOSPITAL_DRIVE_MS = 30_000
const TICK_MS = 1000

/** When each trip step happened (epoch ms). */
export type TripTimes = {
  dispatched: number
  arrived?: number
  started?: number
  reached?: number
}

type OnTrip = {
  /** Shown to the user, e.g. AMB-2026-8412. */
  bookingId: string
  /** 4-digit code the user tells the driver to start the trip. */
  otp: string
  driver: Ambulance
  driverPosition: LatLng
  times: TripTimes
}

export type Hospital = { name: string; coords: LatLng }

/** Statuses mirror `BOOKING_STATUSES` in @workspace/shared. */
export type DispatchState =
  | { status: "idle" }
  | { status: "requested" }
  | {
      status: "offering"
      wave: number
      offeredTo: Ambulance[]
      declined: number
    }
  | (OnTrip & {
      status: "accepted" | "arrived_at_pickup"
      /** Km left to the pickup point. */
      remainingKm: number
    })
  | (OnTrip & {
      /** OTP verified: patient on board, heading to the hospital. */
      status: "in_progress"
      pickup: LatLng
      hospital: Hospital
      /** Mock road route pickup → hospital. */
      route: LatLng[]
      routeKm: number
      /** Km left to the hospital (0 = reached). */
      remainingKm: number
    })
  | { status: "no_rider_available" }

/** Real hospital if it is in town, else a point 3 km away so the demo route stays short. */
function hospitalFor(pickup: LatLng): Hospital {
  const coords =
    distanceKm(pickup, MOCK_DESTINATION_COORDS) <= 15
      ? MOCK_DESTINATION_COORDS
      : offset(pickup, 3, 60)
  return { name: MOCK_DESTINATION, coords }
}

/**
 * Mock of the server dispatch engine (docs/architecture.md §5.2):
 * the nearest eligible drivers (any ambulance type) get offers in waves,
 * first accept wins, and if nobody accepts the booking ends as
 * `no_rider_available` (the UI then offers the 108 / NGO helpline).
 * The accepted driver drives to the pickup, enters the user's OTP
 * (`in_progress`), then drives the patient to the hospital.
 */
export function useMockDispatch(pickup: LatLng | null, fleet: Ambulance[]) {
  const [state, setState] = useState<DispatchState>({ status: "idle" })
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms))
  }, [])

  const toHospital = useCallback(
    (trip: OnTrip, from: LatLng) => {
      const hospital = hospitalFor(from)
      const route = curvePath(from, hospital.coords)
      const routeKm = pathKm(route)
      const steps = route.length - 1
      const tick = Math.max(300, Math.round(HOSPITAL_DRIVE_MS / steps))
      const times = { ...trip.times, started: Date.now() }
      const step = (n: number) => {
        const reached = n >= steps
        setState({
          ...trip,
          status: "in_progress",
          pickup: from,
          hospital,
          route,
          routeKm,
          driverPosition: route[n]!,
          remainingKm: pathKm(route.slice(n)),
          times: reached ? { ...times, reached: Date.now() } : times,
        })
        if (!reached) later(() => step(n + 1), tick)
      }
      step(0)
    },
    [later]
  )

  const drive = useCallback(
    (driver: Ambulance) => {
      if (!pickup) return
      const trip: OnTrip = {
        bookingId: `AMB-${new Date().getFullYear()}-${1000 + Math.floor(Math.random() * 9000)}`,
        otp: String(1000 + Math.floor(Math.random() * 9000)),
        driver,
        driverPosition: driver.position,
        times: { dispatched: Date.now() },
      }
      const start = driver.position
      const steps = Math.round(DRIVE_MS / TICK_MS)
      const step = (n: number) => {
        const position = lerp(start, pickup, n / steps)
        const arrived = n >= steps
        if (arrived) trip.times = { ...trip.times, arrived: Date.now() }
        setState({
          ...trip,
          status: arrived ? "arrived_at_pickup" : "accepted",
          driverPosition: position,
          remainingKm: distanceKm(position, pickup),
        })
        if (!arrived) later(() => step(n + 1), TICK_MS)
        // Mock: the driver types the user's OTP, which starts the trip.
        else later(() => toHospital(trip, pickup), OTP_ENTRY_MS)
      }
      step(0)
    },
    [pickup, later, toHospital]
  )

  const request = useCallback(() => {
    if (!pickup) return
    clearTimers()
    setState({ status: "requested" })

    // PostGIS-style nearest eligible lookup within the matching radius.
    const candidates = fleet
      .filter((a) => a.available)
      .map((a) => ({ a, km: distanceKm(a.position, pickup) }))
      .filter(({ km }) => km <= MATCH_RADIUS_KM)
      .sort((x, y) => x.km - y.km)
      .map(({ a }) => a)

    const runWave = (wave: number, declined: number) => {
      const offeredTo = candidates.slice(
        (wave - 1) * WAVE_SIZE,
        wave * WAVE_SIZE
      )
      if (offeredTo.length === 0) {
        setState({ status: "no_rider_available" })
        return
      }
      setState({ status: "offering", wave, offeredTo, declined })
      const isLastWave = wave * WAVE_SIZE >= candidates.length
      // First accept wins. The last driver always accepts so the demo ends well.
      const winner =
        offeredTo.find(() => Math.random() < ACCEPT_CHANCE) ??
        (isLastWave ? offeredTo[0] : undefined)
      later(() => {
        if (winner) drive(winner)
        else runWave(wave + 1, declined + offeredTo.length)
      }, OFFER_WINDOW_MS)
    }

    later(() => runWave(1, 0), 1200)
  }, [pickup, fleet, clearTimers, later, drive])

  const reset = useCallback(() => {
    clearTimers()
    setState({ status: "idle" })
  }, [clearTimers])

  return { state, request, cancel: reset, reset }
}
