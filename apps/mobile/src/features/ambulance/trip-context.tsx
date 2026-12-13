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

import {
  distanceKm,
  type LatLng,
  MATCH_RADIUS_KM,
  YAVATMAL_CENTER,
} from "@/features/ambulance/geo"
import {
  type Ambulance,
  mockAmbulancesAround,
} from "@/features/ambulance/mock-ambulances"
import { useMockDispatch } from "@/features/ambulance/use-mock-dispatch"

export type Pickup = { coords: LatLng; label: string; live: boolean }

async function detectPickup(): Promise<Pickup> {
  const fallback: Pickup = {
    coords: YAVATMAL_CENTER,
    label: "Yavatmal (city centre)",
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
    let label = "Your current location"
    try {
      const [a] = await Location.reverseGeocodeAsync(coords)
      const text = [a?.name ?? a?.street, a?.district, a?.city]
        .filter(Boolean)
        .join(", ")
      if (text) label = text
    } catch {
      // Address is optional.
    }
    return { coords, label, live: true }
  } catch {
    return fallback
  }
}

type TripContextValue = ReturnType<typeof useMockDispatch> & {
  pickup: Pickup | null
  locating: boolean
  locate: () => Promise<void>
  /** Location is off: the person typed their city. Pickup = city centre. */
  setManualCity: (city: string) => void
  fleet: Ambulance[]
  nearby: { available: number; nearestKm?: number }
}

const TripContext = createContext<TripContextValue | null>(null)

/** One pickup + one active trip shared by the Ambulance and Live Trip tabs. */
export function TripProvider({ children }: { children: ReactNode }) {
  const [pickup, setPickup] = useState<Pickup | null>(null)
  const [locating, setLocating] = useState(true)

  const fleet = useMemo(
    () => (pickup ? mockAmbulancesAround(pickup.coords) : []),
    [pickup]
  )
  const dispatch = useMockDispatch(pickup?.coords ?? null, fleet)

  const locate = useCallback(async () => {
    setLocating(true)
    setPickup(await detectPickup())
    setLocating(false)
  }, [])

  const setManualCity = useCallback((city: string) => {
    setPickup({
      coords: YAVATMAL_CENTER,
      label: `${city} (city centre)`,
      live: false,
    })
    setLocating(false)
  }, [])

  useEffect(() => {
    let alive = true
    detectPickup().then((p) => {
      if (!alive) return
      setPickup(p)
      setLocating(false)
    })
    return () => {
      alive = false
    }
  }, [])

  // Free ambulances of any type within the matching radius.
  const nearby = useMemo(() => {
    if (!pickup) return { available: 0, nearestKm: undefined }
    const kms = fleet
      .filter((a) => a.available)
      .map((a) => distanceKm(a.position, pickup.coords))
      .filter((km) => km <= MATCH_RADIUS_KM)
    return {
      available: kms.length,
      nearestKm: kms.length ? Math.min(...kms) : undefined,
    }
  }, [fleet, pickup])

  const value = useMemo(
    () => ({
      ...dispatch,
      pickup,
      locating,
      locate,
      setManualCity,
      fleet,
      nearby,
    }),
    [dispatch, pickup, locating, locate, setManualCity, fleet, nearby]
  )

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>
}

export function useTrip() {
  const ctx = useContext(TripContext)
  if (!ctx) throw new Error("useTrip must be used inside <TripProvider>")
  return ctx
}
