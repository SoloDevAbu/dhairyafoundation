import { useCallback, useEffect, useRef, useState } from "react"
import { AppState } from "react-native"

import type { ApiFailure, ApiResult } from "@/services/api"

/**
 * Loads data for a screen, with optional polling while the app is open.
 * A failed refresh keeps the last good data and only sets `error`.
 * `key` identifies what is loaded: a new key clears the old data; null = off.
 */
export function useLoad<T>(
  key: string | null,
  load: () => Promise<ApiResult<T>>,
  pollMs?: number
) {
  const [state, setState] = useState<{
    key: string | null
    data: T | null
    error: ApiFailure | null
  }>({ key, data: null, error: null })
  const loadRef = useRef(load)
  loadRef.current = load
  const keyRef = useRef(key)
  keyRef.current = key

  const reload = useCallback(async () => {
    const startedFor = keyRef.current
    if (startedFor === null) return
    const result = await loadRef.current()
    // The screen moved on to something else while this was loading.
    if (keyRef.current !== startedFor) return
    setState((prev) => ({
      key: startedFor,
      data: result.ok
        ? result.data
        : prev.key === startedFor
          ? prev.data
          : null,
      error: result.ok ? null : result,
    }))
  }, [])

  useEffect(() => {
    if (key === null) return
    void reload()
    const timer = pollMs
      ? setInterval(() => {
          if (AppState.currentState === "active") void reload()
        }, pollMs)
      : null
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void reload()
    })
    return () => {
      if (timer) clearInterval(timer)
      sub.remove()
    }
  }, [key, pollMs, reload])

  const current = state.key === key
  const data = current ? state.data : null
  const error = current ? state.error : null
  return { data, error, loading: key !== null && !data && !error, reload }
}
