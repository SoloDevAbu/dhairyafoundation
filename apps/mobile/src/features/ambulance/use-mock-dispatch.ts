import { useCallback, useEffect, useRef, useState } from "react"

import {
  distanceKm,
  type LatLng,
  lerp,
  MATCH_RADIUS_KM,
} from "@/features/ambulance/geo"
import type { Ambulance } from "@/features/ambulance/mock-ambulances"

/** Drivers offered the booking at once (one "wave"). */
const WAVE_SIZE = 2
/** How long each wave of offers stays open before moving on (ms). */
const OFFER_WINDOW_MS = 3000
/** Chance a driver accepts an offer in the mock. */
const ACCEPT_CHANCE = 0.6
/** Mock trip is sped up: the driver reaches the user in about this long (ms). */
const DRIVE_MS = 25_000
const TICK_MS = 1000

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
  | {
      status: "accepted" | "arrived_at_pickup"
      driver: Ambulance
      driverPosition: LatLng
      remainingKm: number
    }
  | { status: "no_rider_available" }

/**
 * Mock of the server dispatch engine (docs/architecture.md §5.2):
 * the nearest eligible drivers (any ambulance type) get offers in waves,
 * first accept wins, and if nobody accepts the booking ends as
 * `no_rider_available` (the UI then offers the 108 / NGO helpline).
 * The accepted driver then drives towards the pickup point.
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

  const drive = useCallback(
    (driver: Ambulance) => {
      if (!pickup) return
      const start = driver.position
      const steps = Math.round(DRIVE_MS / TICK_MS)
      const step = (n: number) => {
        const position = lerp(start, pickup, n / steps)
        const remainingKm = distanceKm(position, pickup)
        const arrived = n >= steps
        setState({
          status: arrived ? "arrived_at_pickup" : "accepted",
          driver,
          driverPosition: position,
          remainingKm,
        })
        if (!arrived) later(() => step(n + 1), TICK_MS)
      }
      step(0)
    },
    [pickup, later]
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
