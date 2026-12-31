import { useEffect, useState } from "react"

import { distanceKm, type LatLng } from "@/features/maps/geo"
import { useRoute } from "@/features/maps/use-route"

/** Ask the router again only after the vehicle has moved this far. */
const REROUTE_KM = 0.3

/** Road route from a moving vehicle to its target, without a request per GPS point. */
export function useLeg(vehicle: LatLng | null, target: LatLng | null) {
  const [from, setFrom] = useState<LatLng | null>(null)
  useEffect(() => {
    setFrom((prev) =>
      !vehicle
        ? null
        : prev && distanceKm(prev, vehicle) < REROUTE_KM
          ? prev
          : vehicle
    )
  }, [vehicle])
  return useRoute(from, target)
}
