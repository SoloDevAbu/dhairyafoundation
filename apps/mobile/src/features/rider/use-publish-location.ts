import * as Location from "expo-location"
import { useEffect, useState } from "react"
import { AppState } from "react-native"

import type { ApiResult } from "@/services/api"
import { type GpsFix, publishLocation } from "@/services/driver"

const DEFAULT_INTERVAL_S = 10

/** One fresh GPS position, asking for permission when needed. */
export async function readGps(): Promise<ApiResult<GpsFix>> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync()
    if (!permission.granted) {
      return {
        ok: false,
        code: "NO_PERMISSION",
        message:
          "Location is blocked for this app. Allow it in the phone's Settings.",
      }
    }
    const { coords } = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    })
    return {
      ok: true,
      data: {
        latitude: coords.latitude,
        longitude: coords.longitude,
        heading: coords.heading,
        speed: coords.speed,
        accuracy: coords.accuracy,
      },
    }
  } catch {
    return {
      ok: false,
      code: "NO_GPS",
      message: "GPS is off or has no signal. Turn it on and try again.",
    }
  }
}

/**
 * Shares this phone's position while `on` and the app is open, as often as the
 * server asks. It stops by itself when the journey ends.
 */
export function usePublishLocation(on: boolean) {
  const [position, setPosition] = useState<GpsFix | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    if (!on) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const tick = async () => {
      let waitSeconds = DEFAULT_INTERVAL_S
      if (AppState.currentState === "active") {
        const gps = await readGps()
        if (stopped) return
        if (gps.ok) {
          setPosition(gps.data)
          const sent = await publishLocation(gps.data)
          if (stopped) return
          if (sent.ok) waitSeconds = Math.max(3, sent.data)
          setProblem(sent.ok ? null : sent.message)
        } else {
          setProblem(gps.message)
        }
      }
      timer = setTimeout(tick, waitSeconds * 1000)
    }
    void tick()

    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      setPosition(null)
      setProblem(null)
    }
  }, [on])

  return { position, problem }
}
