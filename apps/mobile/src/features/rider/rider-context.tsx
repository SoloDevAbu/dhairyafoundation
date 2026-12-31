import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react"

import { useAuth } from "@/features/auth/auth-context"
import { istDateKey } from "@/features/booking/schedule"
import type { Booking } from "@/features/booking/types"
import { showRequestsBlocked } from "@/features/rider/eligibility"
import { usePublishLocation } from "@/features/rider/use-publish-location"
import { showAlert } from "@/lib/app-alert"
import { useLoad } from "@/lib/use-load"
import { listBookings } from "@/services/ambulance"
import type { ApiFailure } from "@/services/api"
import {
  type Eligibility,
  getEligibility,
  getOwnCard,
  type GpsFix,
  type Invitation,
  listInvitations,
  type OwnCard,
  setAvailability,
} from "@/services/driver"

/**
 * Driver side of Ambulance V2 (docs/driver-registration-and-booking-flow.md),
 * live from the backend: eligibility, city requests, and this driver's
 * journeys. While a journey is live the phone's position is shared.
 */

/** A booking seen by its driver. */
export type Journey = Booking

const isLive = (j: Journey) =>
  j.status === "driver_en_route" ||
  j.status === "arrived_at_pickup" ||
  j.status === "in_progress"

type RiderValue = {
  name: string
  phone: string | null
  card: OwnCard | null
  eligibility: Eligibility | null
  requestsEnabled: boolean
  /** Turning requests on / off is on its way to the server. */
  switching: boolean
  setRequestsEnabled: (on: boolean) => Promise<void>
  invitations: Invitation[]
  pendingCount: number
  journeys: Journey[]
  activeJourney: Journey | null
  /** Completed journeys, newest first. */
  trips: Journey[]
  loading: boolean
  /** First thing that could not be loaded; older data stays on screen. */
  error: ApiFailure | null
  refresh: () => Promise<void>
  /** This phone's position while a journey is live. */
  position: GpsFix | null
  /** Why the position is not being shared right now. */
  locationProblem: string | null
}

const RiderContext = createContext<RiderValue | null>(null)

export function RiderProvider({ children }: { children: ReactNode }) {
  const { context } = useAuth()
  const riderId = context?.rider?.id ?? null
  const [switching, setSwitching] = useState(false)

  const card = useLoad(riderId, () => getOwnCard(riderId!))
  const eligibility = useLoad(riderId, getEligibility, 60_000)
  const inbox = useLoad(riderId, listInvitations, 10_000)
  const booked = useLoad(riderId, () => listBookings("driver"), 20_000)

  const reloads = [
    card.reload,
    eligibility.reload,
    inbox.reload,
    booked.reload,
  ]
  const refresh = useCallback(async () => {
    await Promise.all(reloads.map((reload) => reload()))
    // Every `reload` from useLoad is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, reloads)

  const setRequestsEnabled = useCallback(
    async (on: boolean) => {
      setSwitching(true)
      const result = await setAvailability(on)
      // Ask the server again why it refused, so the pop-up names the reason.
      const [reasons] = await Promise.all([
        !result.ok && on ? getEligibility() : null,
        refresh(),
      ])
      setSwitching(false)
      if (result.ok) return
      if (on) {
        showRequestsBlocked(
          reasons?.ok ? reasons.data.blocking : [],
          result.message
        )
      } else showAlert("Requests are still on", result.message)
    },
    [refresh]
  )

  const journeys = useMemo(
    () =>
      [...(booked.data ?? [])].sort(
        (a, b) => a.scheduledStart - b.scheduledStart
      ),
    [booked.data]
  )
  const activeJourney = journeys.find(isLive) ?? null
  const { position, problem } = usePublishLocation(activeJourney !== null)

  const value = useMemo<RiderValue>(() => {
    const invitations = inbox.data ?? []
    return {
      name: context?.profile.full_name ?? "Driver",
      phone: context?.profile.phone ?? null,
      card: card.data,
      eligibility: eligibility.data,
      requestsEnabled: eligibility.data?.requestsEnabled ?? false,
      switching,
      setRequestsEnabled,
      invitations,
      pendingCount: invitations.filter((i) => i.status === "pending").length,
      journeys,
      activeJourney,
      trips: journeys
        .filter((j) => j.status === "completed")
        .sort((a, b) => b.updatedAt - a.updatedAt),
      loading:
        card.loading || eligibility.loading || inbox.loading || booked.loading,
      error: card.error ?? eligibility.error ?? inbox.error ?? booked.error,
      refresh,
      position,
      locationProblem: problem,
    }
  }, [
    context,
    card.data,
    card.loading,
    card.error,
    eligibility.data,
    eligibility.loading,
    eligibility.error,
    inbox.data,
    inbox.loading,
    inbox.error,
    booked.loading,
    booked.error,
    switching,
    setRequestsEnabled,
    journeys,
    activeJourney,
    refresh,
    position,
    problem,
  ])

  return <RiderContext.Provider value={value}>{children}</RiderContext.Provider>
}

export function useRider() {
  const ctx = useContext(RiderContext)
  if (!ctx) throw new Error("useRider must be used inside <RiderProvider>")
  return ctx
}

/** Trips finished today (IST). */
export const todayTrips = (trips: Journey[]) => {
  const today = istDateKey(Date.now())
  return trips.filter((t) => istDateKey(t.updatedAt) === today)
}

export const sumFares = (trips: Journey[]) =>
  trips.reduce((s, t) => s + t.farePaise, 0)
