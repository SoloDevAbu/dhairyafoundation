import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react"

import type { AmbulanceType } from "@/features/ambulance/ambulance-types"

/** Signed-in driver (mock until rider profiles come from Supabase). */
export const MOCK_RIDER = {
  name: "Suresh Patil",
  phone: "9823144501",
  vehicleNumber: "MH-29-AB-1042",
  type: "advanced_life_support" as AmbulanceType,
}

/** Driver payout rate card per ambulance type (₹). Mock until admin-set rates exist. */
export const RIDER_RATE_CARDS: Record<
  AmbulanceType,
  { base: number; perKm: number }
> = {
  basic_life_support: { base: 300, perKm: 25 },
  advanced_life_support: { base: 450, perKm: 35 },
  patient_transport: { base: 200, perKm: 15 },
}

export const SHORT_TYPE: Record<AmbulanceType, string> = {
  basic_life_support: "BLS",
  advanced_life_support: "ICU",
  patient_transport: "Transport",
}

export type RideRequest = {
  id: string
  from: string
  fromDetail: string
  to: string
  /** Driver → pickup distance. */
  pickupKm: number
  /** Pickup → hospital distance (paid). */
  tripKm: number
  note: string
  patientPhone: string
  pickupLat: number
  pickupLng: number
}

export type RiderTrip = {
  id: string
  when: string
  from: string
  fromDetail?: string
  to: string
  km: number
  payout: number
}

export const payoutFor = (km: number, type: AmbulanceType) => {
  const r = RIDER_RATE_CARDS[type]
  return Math.round(r.base + r.perKm * km)
}

const INITIAL_REQUESTS: RideRequest[] = [
  {
    id: "AMB-2026-8412",
    from: "Civil Lines",
    fromDetail: "Near Bus Stand, Yavatmal",
    to: "VNMC Hospital",
    pickupKm: 1.2,
    tripKm: 3.8,
    note: "Breathing difficulty · 62 yrs",
    patientPhone: "+919800000002",
    pickupLat: 20.3925,
    pickupLng: 78.1302,
  },
]

const INITIAL_TRIPS: RiderTrip[] = [
  {
    id: "AMB-2026-8398",
    when: "Today, 09:10 AM",
    from: "Arni Road",
    to: "VNMC Hospital",
    km: 12.4,
    payout: 884,
  },
  {
    id: "AMB-2026-8371",
    when: "Today, 07:45 AM",
    from: "Wadgaon",
    to: "Criticare Hospital",
    km: 9.6,
    payout: 786,
  },
  {
    id: "AMB-2026-8350",
    when: "Today, 06:20 AM",
    from: "Lohara",
    to: "District Hospital",
    km: 10,
    payout: 780,
  },
  {
    id: "AMB-2026-8302",
    when: "Yesterday, 08:55 PM",
    from: "Darwha Road",
    to: "VNMC Hospital",
    km: 7.2,
    payout: 702,
  },
  {
    id: "AMB-2026-8264",
    when: "Yesterday, 02:30 PM",
    from: "Pusad Naka",
    to: "Criticare Hospital",
    km: 5.4,
    payout: 639,
  },
]

type RiderValue = {
  onDuty: boolean
  setOnDuty: (v: boolean) => void
  /** New requests offered to this driver (only while on duty). */
  requests: RideRequest[]
  active: RideRequest | null
  trips: RiderTrip[]
  accept: (id: string) => void
  decline: (id: string) => void
  completeActive: () => RiderTrip | null
}

const RiderContext = createContext<RiderValue | null>(null)

/** Driver duty state, offered rides, the accepted ride and trip history (mock). */
export function RiderProvider({ children }: { children: ReactNode }) {
  const [onDuty, setOnDuty] = useState(true)
  const [pending, setPending] = useState(INITIAL_REQUESTS)
  const [active, setActive] = useState<RideRequest | null>(null)
  const [trips, setTrips] = useState(INITIAL_TRIPS)

  const accept = useCallback((id: string) => {
    setPending((list) => {
      const ride = list.find((r) => r.id === id)
      if (ride) setActive(ride)
      return list.filter((r) => r.id !== id)
    })
  }, [])

  const decline = useCallback((id: string) => {
    setPending((list) => list.filter((r) => r.id !== id))
  }, [])

  /** Ends the active ride, adds it to trips and returns it (for the receipt). */
  const completeActive = useCallback((): RiderTrip | null => {
    if (!active) return null
    const d = new Date()
    const h = d.getHours()
    const time = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
    const trip: RiderTrip = {
      id: active.id,
      when: `Today, ${time}`,
      from: active.from,
      fromDetail: active.fromDetail,
      to: active.to,
      km: active.tripKm,
      payout: payoutFor(active.tripKm, MOCK_RIDER.type),
    }
    setTrips((t) => [trip, ...t.filter((x) => x.id !== trip.id)])
    setActive(null)
    return trip
  }, [active])

  const value = useMemo(
    () => ({
      onDuty,
      setOnDuty,
      requests: onDuty ? pending : [],
      active,
      trips,
      accept,
      decline,
      completeActive,
    }),
    [onDuty, pending, active, trips, accept, decline, completeActive]
  )

  return <RiderContext.Provider value={value}>{children}</RiderContext.Provider>
}

export function useRider() {
  const ctx = useContext(RiderContext)
  if (!ctx) throw new Error("useRider must be used inside <RiderProvider>")
  return ctx
}

/** Trips whose `when` starts with "Today". */
export const todayTrips = (trips: RiderTrip[]) =>
  trips.filter((t) => t.when.startsWith("Today"))

/** ₹1,250 (Indian digit grouping). */
export const inr = (n: number) =>
  `₹${Math.round(n)
    .toString()
    .replace(/\B(?=(\d{2})+(\d)(?!\d))/g, ",")}`
