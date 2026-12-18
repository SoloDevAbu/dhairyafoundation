import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"

import { estimateFarePaise } from "@/features/booking/fare"
import {
  istDateKey,
  istInstant,
  plannedDurationMin,
  SCHEDULE,
} from "@/features/booking/schedule"
import type {
  AmbulanceCategory,
  BookingStatus,
  FacilityCode,
  PaymentMethod,
  Place,
  ResponseStatus,
} from "@/features/booking/types"
import { type LatLng, offset, YAVATMAL_CENTER } from "@/features/maps/geo"

/**
 * Driver side of Ambulance V2 (docs/driver-registration-and-booking-flow.md),
 * mock until Phases 13–18 exist:
 * - "Requests" toggle (opt-in to city invitations, independent of GPS),
 * - inbox: accept (freezes the quote) / reject / withdraw; no time is reserved,
 * - the user picks one driver; the chosen one gets a confirmed journey,
 * - calendar: weekly hours, blocked time, confirmed journeys,
 * - journey: start pickup → arrived → start trip → complete.
 */

/** Signed-in approved driver (mock). */
export const MOCK_RIDER = {
  name: "Suresh Patil",
  phone: "9823144501",
  vehicleNumber: "MH 29 AB 1042",
  vehicleModel: "Tata Winger ICU",
  category: "advanced" as AmbulanceCategory,
  facilities: ["monitor", "oxygen", "defibrillator", "ventilator", "ac"] as FacilityCode[],
  city: "Yavatmal",
  /** Where the driver parks; the mock journey starts here. */
  base: offset(YAVATMAL_CENTER, 1.4, 250),
}

/** NGO commission snapshot on a completed trip (basis points, ADR-006). */
export const COMMISSION_BPS = 1000

export type Invitation = {
  id: string
  /** Coarse pickup area only (no exact address before confirmation). */
  pickupArea: string
  destinationArea: string
  distanceKm: number
  receivedAt: number
  expiresAt: number
  status: ResponseStatus
  /** Rate frozen at acceptance; preview uses the current rate. */
  acceptedRatePaise?: number
  /** Demo: what the user will do after this driver accepts. */
  outcome: "selected" | "not_selected"
  journeyId?: string
  /** Private details, shown only once the user picks this driver. */
  private: {
    pickup: Place
    destination: Place
    patientName: string
    patientPhone: string
    paymentMethod: PaymentMethod
  }
}

export type Journey = {
  id: string
  code: string
  start: number
  end: number
  pickup: Place
  destination: Place
  patientName: string
  patientPhone: string
  distanceKm: number
  farePaise: number
  ratePaisePerKm: number
  paymentMethod: PaymentMethod
  status: BookingStatus
  /** Live leg progress (0–1) for the moving map. */
  progress: number
  completedAt?: number
}

export type RiderTrip = {
  id: string
  when: string
  from: string
  fromDetail?: string
  to: string
  km: number
  /** Fare collected for the trip (₹). */
  payout: number
  /** NGO commission due on it (₹). */
  commission: number
}

export type WeeklyDay = { weekday: number; on: boolean; from: string; to: string }
export type TimeBlock = { id: string; start: number; end: number; reason: string }

const MIN = 60_000

const place = (id: string, name: string, detail: string, coords: LatLng): Place => ({
  id,
  name,
  detail,
  coords,
  kind: "place",
})

const VNMC = place("vnmc", "VNMC Government Medical College", "Medical College Rd, Yavatmal", {
  latitude: 20.3888,
  longitude: 78.1204,
})
const GMC_NGP = place("gmc-ngp", "GMC Hospital Nagpur", "Medical Square, Nagpur", {
  latitude: 21.1312,
  longitude: 79.0939,
})
const SEVAGRAM = place("wardha", "Sevagram Hospital (MGIMS)", "Sevagram, Wardha", {
  latitude: 20.7339,
  longitude: 78.6619,
})

function initialInvitations(now: number): Invitation[] {
  return [
    {
      id: "inv-1",
      pickupArea: "Civil Lines, Yavatmal",
      destinationArea: "Nagpur",
      distanceKm: 152.4,
      receivedAt: now - 2 * MIN,
      expiresAt: now + 13 * MIN,
      status: "pending",
      outcome: "selected",
      private: {
        pickup: place("p1", "12, Shivaji Nagar, Civil Lines", "Near Bus Stand, Yavatmal", {
          latitude: 20.3925,
          longitude: 78.1302,
        }),
        destination: GMC_NGP,
        patientName: "Meena Kale",
        patientPhone: "+919800000002",
        paymentMethod: "cash",
      },
    },
    {
      id: "inv-2",
      pickupArea: "Wadgaon, Yavatmal",
      destinationArea: "Yavatmal",
      distanceKm: 4.6,
      receivedAt: now - 30_000,
      expiresAt: now + 14 * MIN,
      status: "pending",
      outcome: "not_selected",
      private: {
        pickup: place("p2", "Plot 44, Wadgaon Road", "Wadgaon, Yavatmal", {
          latitude: 20.3792,
          longitude: 78.1382,
        }),
        destination: VNMC,
        patientName: "Ramesh Bhoyar",
        patientPhone: "+919800000003",
        paymentMethod: "online",
      },
    },
    {
      id: "inv-3",
      pickupArea: "Arni Road, Yavatmal",
      destinationArea: "Wardha",
      distanceKm: 86.2,
      receivedAt: now - 40 * MIN,
      expiresAt: now - 25 * MIN,
      status: "expired",
      outcome: "not_selected",
      private: {
        pickup: place("p3", "Arni Road", "Yavatmal", { latitude: 20.38, longitude: 78.14 }),
        destination: SEVAGRAM,
        patientName: "—",
        patientPhone: "",
        paymentMethod: "cash",
      },
    },
  ]
}

function initialJourneys(now: number, rate: number): Journey[] {
  // One confirmed journey already on the calendar, so the calendar is never empty.
  const day = istDateKey(now + 2 * 86_400_000)
  const km = 6.8
  const start = istInstant(day, "09:30")
  return [
    {
      id: "jrn-seed",
      code: "DF-418230",
      start,
      end: start + (plannedDurationMin(km) + SCHEDULE.turnaroundMin) * MIN,
      pickup: place("p4", "Darwha Road, near Petrol Pump", "Yavatmal", {
        latitude: 20.3842,
        longitude: 78.1121,
      }),
      destination: VNMC,
      patientName: "Kamal Deshpande",
      patientPhone: "+919800000004",
      distanceKm: km,
      farePaise: estimateFarePaise(km, rate),
      ratePaisePerKm: rate,
      paymentMethod: "cash",
      status: "confirmed",
      progress: 0,
    },
  ]
}

const INITIAL_TRIPS: RiderTrip[] = [
  { id: "DF-417902", when: "Today, 09:10 AM", from: "Arni Road", to: "VNMC Hospital", km: 12.4, payout: 372, commission: 37 },
  { id: "DF-417871", when: "Today, 07:45 AM", from: "Wadgaon", to: "Criticare Hospital", km: 9.6, payout: 288, commission: 29 },
  { id: "DF-417802", when: "Yesterday, 08:55 PM", from: "Darwha Road", to: "VNMC Hospital", km: 7.2, payout: 216, commission: 22 },
  { id: "DF-417764", when: "Yesterday, 02:30 PM", from: "Pusad Naka", to: "Criticare Hospital", km: 5.4, payout: 162, commission: 16 },
]

const DEFAULT_WEEK: WeeklyDay[] = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  on: weekday !== 0,
  from: "06:00",
  to: "22:00",
}))

export type EligibilityBlock = "requests_off" | "no_hours" | "dues"

type RiderValue = {
  requestsEnabled: boolean
  setRequestsEnabled: (v: boolean) => void
  ratePaisePerKm: number
  setRate: (paise: number) => void
  invitations: Invitation[]
  pendingCount: number
  accept: (id: string) => void
  reject: (id: string) => void
  withdraw: (id: string) => void
  journeys: Journey[]
  activeJourney: Journey | null
  startPickup: (id: string) => void
  markArrived: (id: string) => void
  startTrip: (id: string) => void
  complete: (id: string) => RiderTrip | null
  week: WeeklyDay[]
  setDay: (weekday: number, on: boolean) => void
  blocks: TimeBlock[]
  blockDay: (dateKey: string) => void
  unblock: (id: string) => void
  trips: RiderTrip[]
  duesRupees: number
  eligibility: EligibilityBlock[]
}

const RiderContext = createContext<RiderValue | null>(null)

/** Seconds after accepting until the (simulated) user decides. */
const USER_DECIDES_AFTER_MS = 10_000
const LEG_DEMO_SECONDS = 60

export function RiderProvider({ children }: { children: ReactNode }) {
  const [requestsEnabled, setRequestsEnabled] = useState(true)
  const [ratePaisePerKm, setRate] = useState(3000)
  const [invitations, setInvitations] = useState(() => initialInvitations(Date.now()))
  const [journeys, setJourneys] = useState(() => initialJourneys(Date.now(), 3000))
  const [week, setWeek] = useState(DEFAULT_WEEK)
  const [blocks, setBlocks] = useState<TimeBlock[]>([])
  const [trips, setTrips] = useState(INITIAL_TRIPS)

  // Pending invitations expire at their deadline.
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now()
      setInvitations((list) =>
        list.some((i) => (i.status === "pending" || i.status === "accepted") && i.expiresAt <= now)
          ? list.map((i) =>
              (i.status === "pending" || i.status === "accepted") && i.expiresAt <= now
                ? { ...i, status: "expired" }
                : i
            )
          : list
      )
    }, 1000)
    return () => clearInterval(t)
  }, [])

  const accept = useCallback(
    (id: string) => {
      const frozen = ratePaisePerKm
      setInvitations((list) =>
        list.map((i) =>
          i.id === id && i.status === "pending"
            ? { ...i, status: "accepted", acceptedRatePaise: frozen }
            : i
        )
      )
      // Demo: the user compares and decides a little later.
      setTimeout(() => {
        setInvitations((list) => {
          const inv = list.find((i) => i.id === id)
          if (!inv || inv.status !== "accepted") return list
          if (inv.outcome === "not_selected") {
            return list.map((i) => (i.id === id ? { ...i, status: "not_selected" } : i))
          }
          const now = Date.now()
          const day = istDateKey(now + 86_400_000)
          const start = istInstant(day, "10:00")
          const rate = inv.acceptedRatePaise ?? frozen
          const journey: Journey = {
            id: `jrn-${id}`,
            code: `DF-${Math.floor(100000 + Math.random() * 900000)}`,
            start,
            end: start + (plannedDurationMin(inv.distanceKm) + SCHEDULE.turnaroundMin) * MIN,
            pickup: inv.private.pickup,
            destination: inv.private.destination,
            patientName: inv.private.patientName,
            patientPhone: inv.private.patientPhone,
            distanceKm: inv.distanceKm,
            farePaise: estimateFarePaise(inv.distanceKm, rate),
            ratePaisePerKm: rate,
            paymentMethod: inv.private.paymentMethod,
            status: "confirmed",
            progress: 0,
          }
          setJourneys((j) => [...j, journey].sort((a, b) => a.start - b.start))
          return list.map((i) =>
            i.id === id ? { ...i, status: "selected", journeyId: journey.id } : i
          )
        })
      }, USER_DECIDES_AFTER_MS)
    },
    [ratePaisePerKm]
  )

  const reject = useCallback((id: string) => {
    setInvitations((list) =>
      list.map((i) => (i.id === id && i.status === "pending" ? { ...i, status: "rejected" } : i))
    )
  }, [])

  const withdraw = useCallback((id: string) => {
    setInvitations((list) =>
      list.map((i) => (i.id === id && i.status === "accepted" ? { ...i, status: "withdrawn" } : i))
    )
  }, [])

  // Turning requests off withdraws open interest (confirmed journeys stay).
  const toggleRequests = useCallback((on: boolean) => {
    setRequestsEnabled(on)
    if (!on) {
      setInvitations((list) =>
        list.map((i) =>
          i.status === "pending" || i.status === "accepted" ? { ...i, status: "withdrawn" } : i
        )
      )
    }
  }, [])

  const patch = (id: string, fn: (j: Journey) => Journey) =>
    setJourneys((list) => list.map((j) => (j.id === id ? fn(j) : j)))

  const startPickup = useCallback((id: string) => {
    patch(id, (j) => (j.status === "confirmed" ? { ...j, status: "driver_en_route", progress: 0 } : j))
  }, [])
  const markArrived = useCallback((id: string) => {
    patch(id, (j) =>
      j.status === "driver_en_route" ? { ...j, status: "arrived_at_pickup", progress: 1 } : j
    )
  }, [])
  const startTrip = useCallback((id: string) => {
    patch(id, (j) =>
      j.status === "arrived_at_pickup" ? { ...j, status: "in_progress", progress: 0 } : j
    )
  }, [])

  const moving = journeys.some(
    (j) => (j.status === "driver_en_route" || j.status === "in_progress") && j.progress < 1
  )
  useEffect(() => {
    if (!moving) return
    const t = setInterval(() => {
      setJourneys((list) =>
        list.map((j) =>
          (j.status === "driver_en_route" || j.status === "in_progress") && j.progress < 1
            ? { ...j, progress: Math.min(1, j.progress + 1 / LEG_DEMO_SECONDS) }
            : j
        )
      )
    }, 1000)
    return () => clearInterval(t)
  }, [moving])

  const complete = useCallback(
    (id: string): RiderTrip | null => {
      const j = journeys.find((x) => x.id === id)
      if (!j || j.status !== "in_progress") return null
      const d = new Date()
      const h = d.getHours()
      const time = `${String(h % 12 || 12).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
      const fare = j.farePaise / 100
      const trip: RiderTrip = {
        id: j.code,
        when: `Today, ${time}`,
        from: j.pickup.name,
        fromDetail: j.pickup.detail,
        to: j.destination.name,
        km: Math.round(j.distanceKm * 10) / 10,
        payout: Math.round(fare),
        commission: Math.round((fare * COMMISSION_BPS) / 10_000),
      }
      setTrips((t) => [trip, ...t.filter((x) => x.id !== trip.id)])
      patch(id, (x) => ({ ...x, status: "completed", progress: 1, completedAt: Date.now() }))
      return trip
    },
    [journeys]
  )

  const setDay = useCallback((weekday: number, on: boolean) => {
    setWeek((w) => w.map((d) => (d.weekday === weekday ? { ...d, on } : d)))
  }, [])

  const blockDay = useCallback((dateKey: string) => {
    setBlocks((b) => [
      ...b,
      {
        id: `blk-${dateKey}`,
        start: istInstant(dateKey, "00:00"),
        end: istInstant(dateKey, "23:59"),
        reason: "Not available",
      },
    ])
  }, [])
  const unblock = useCallback((id: string) => {
    setBlocks((b) => b.filter((x) => x.id !== id))
  }, [])

  const activeJourney =
    journeys.find(
      (j) =>
        j.status === "driver_en_route" ||
        j.status === "arrived_at_pickup" ||
        j.status === "in_progress"
    ) ?? null

  const duesRupees = trips.reduce((s, t) => s + t.commission, 0)
  const eligibility: EligibilityBlock[] = [
    ...(!requestsEnabled ? (["requests_off"] as const) : []),
    ...(!week.some((d) => d.on) ? (["no_hours"] as const) : []),
  ]

  const value = useMemo<RiderValue>(
    () => ({
      requestsEnabled,
      setRequestsEnabled: toggleRequests,
      ratePaisePerKm,
      setRate,
      invitations,
      pendingCount: invitations.filter((i) => i.status === "pending").length,
      accept,
      reject,
      withdraw,
      journeys,
      activeJourney,
      startPickup,
      markArrived,
      startTrip,
      complete,
      week,
      setDay,
      blocks,
      blockDay,
      unblock,
      trips,
      duesRupees,
      eligibility,
    }),
    [
      requestsEnabled,
      toggleRequests,
      ratePaisePerKm,
      invitations,
      accept,
      reject,
      withdraw,
      journeys,
      activeJourney,
      startPickup,
      markArrived,
      startTrip,
      complete,
      week,
      setDay,
      blocks,
      blockDay,
      unblock,
      trips,
      duesRupees,
      eligibility,
    ]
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
