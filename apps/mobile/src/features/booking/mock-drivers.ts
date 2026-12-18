import { istDateKey, istInstant } from "@/features/booking/schedule"
import type {
  DriverProfile,
  ServiceCity,
  Slot,
} from "@/features/booking/types"
import { offset } from "@/features/maps/geo"

/**
 * Fictional approved drivers serving a city (mock of the recipient snapshot:
 * active, approved, opted in, verified profile, positive rate, free future time).
 * Each also carries how the simulation answers the request.
 */
type Template = Omit<
  DriverProfile,
  "riderId" | "base" | "vehicleNumber" | "initials"
> & { km: number; bearing: number; plate: string }

const EVERY_DAY = (from: string, to: string): [number, string, string][] =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => [d, from, to])

const WEEKDAYS_ONLY = (from: string, to: string): [number, string, string][] =>
  [1, 2, 3, 4, 5, 6].map((d) => [d, from, to])

const TEMPLATES: Template[] = [
  {
    name: "Rajesh Wankhede",
    verified: true,
    category: "basic",
    facilities: ["stretcher", "wheelchair"],
    vehicleModel: "Maruti Eeco Ambulance",
    averageRating: 4.5,
    reviewCount: 12,
    ratePaisePerKm: 1500,
    phone: "+919000000101",
    weeklyHours: EVERY_DAY("06:00", "22:00"),
    answerAfterSec: 4,
    answer: "accept",
    km: 2.1,
    bearing: 40,
    plate: "AB 1042",
  },
  {
    name: "Amit Deshmukh",
    verified: true,
    category: "medium",
    facilities: ["oxygen", "stretcher", "paramedic"],
    vehicleModel: "Force Traveller",
    averageRating: 4.8,
    reviewCount: 18,
    ratePaisePerKm: 2000,
    phone: "+919000000102",
    weeklyHours: EVERY_DAY("07:00", "23:00"),
    answerAfterSec: 8,
    answer: "accept",
    km: 3.4,
    bearing: 160,
    plate: "CD 2201",
  },
  {
    name: "Suresh Patil",
    verified: true,
    category: "advanced",
    facilities: ["monitor", "oxygen", "defibrillator", "ventilator", "ac"],
    vehicleModel: "Tata Winger ICU",
    averageRating: null,
    reviewCount: 0,
    ratePaisePerKm: 3000,
    phone: "+919000000103",
    weeklyHours: EVERY_DAY("00:00", "23:59"),
    answerAfterSec: 13,
    answer: "accept",
    km: 1.4,
    bearing: 250,
    plate: "EF 3310",
  },
  {
    name: "Vikas Thakre",
    verified: true,
    category: "basic",
    facilities: ["stretcher"],
    vehicleModel: "Mahindra Bolero Ambulance",
    averageRating: 4.1,
    reviewCount: 34,
    ratePaisePerKm: 1400,
    phone: "+919000000104",
    weeklyHours: WEEKDAYS_ONLY("08:00", "20:00"),
    answerAfterSec: 6,
    answer: "reject",
    km: 4.2,
    bearing: 300,
    plate: "GH 4420",
  },
  {
    name: "Prashant Raut",
    verified: true,
    category: "medium",
    facilities: ["oxygen", "stretcher", "ac"],
    vehicleModel: "Force Traveller",
    averageRating: 4.6,
    reviewCount: 41,
    ratePaisePerKm: 1850,
    phone: "+919000000105",
    weeklyHours: EVERY_DAY("05:00", "21:00"),
    answerAfterSec: 19,
    answer: "accept",
    km: 5.5,
    bearing: 120,
    plate: "JK 5530",
  },
  {
    name: "Nitin Bhoyar",
    verified: true,
    category: "advanced",
    facilities: ["monitor", "oxygen", "defibrillator", "paramedic"],
    vehicleModel: "Tata Winger ICU",
    averageRating: 4.9,
    reviewCount: 57,
    ratePaisePerKm: 3200,
    phone: "+919000000106",
    weeklyHours: EVERY_DAY("06:00", "23:30"),
    answerAfterSec: 26,
    answer: "accept",
    km: 2.9,
    bearing: 210,
    plate: "LM 6640",
  },
  {
    name: "Kiran Meshram",
    verified: true,
    category: "basic",
    facilities: ["stretcher", "oxygen"],
    vehicleModel: "Maruti Eeco Ambulance",
    averageRating: 3.9,
    reviewCount: 8,
    ratePaisePerKm: 1300,
    phone: "+919000000107",
    weeklyHours: EVERY_DAY("09:00", "18:00"),
    answerAfterSec: 30,
    answer: "ignore",
    km: 6.1,
    bearing: 20,
    plate: "NP 7750",
  },
]

const initialsOf = (name: string) =>
  name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()

/** Every eligible driver serving `city` (city-wide, not a GPS radius). */
export function driversForCity(city: ServiceCity): DriverProfile[] {
  return TEMPLATES.map(({ km, bearing, plate, ...t }, i) => ({
    ...t,
    riderId: `${city.code.toLowerCase()}-drv-${i + 1}`,
    initials: initialsOf(t.name),
    vehicleNumber: `MH ${city.code === "PNQ" ? "12" : city.code === "NGP" ? "31" : city.code === "AMT" ? "27" : "29"} ${plate}`,
    base: offset(city.center, km, bearing),
  }))
}

/** Existing reservations of other customers (so some times show as taken). */
export function driverBusyBlocks(driver: DriverProfile, now = Date.now()): Slot[] {
  const seed = Number(driver.riderId.split("-").pop() ?? 1)
  const tomorrow = istDateKey(now + 86_400_000)
  const dayAfter = istDateKey(now + 2 * 86_400_000)
  const blocks: Slot[] = [
    {
      start: istInstant(tomorrow, seed % 2 ? "10:00" : "13:00"),
      end: istInstant(tomorrow, seed % 2 ? "13:30" : "16:30"),
    },
  ]
  if (seed % 3 === 0) {
    blocks.push({
      start: istInstant(dayAfter, "08:00"),
      end: istInstant(dayAfter, "12:00"),
    })
  }
  return blocks
}
