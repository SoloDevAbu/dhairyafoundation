"use client"

import { useEffect, useRef } from "react"

import { getPublicEnv } from "@/lib/env"

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"

interface TurnstileRenderOptions {
  sitekey: string
  theme?: "auto" | "light" | "dark"
  callback?: (token: string) => void
  "expired-callback"?: () => void
  "error-callback"?: () => void
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let turnstileLoad: Promise<TurnstileApi> | null = null

/**
 * Loads Cloudflare's script once and tells every widget when it is ready.
 * `next/script` calls `onReady` only for the first of several components that
 * share a script, so a second widget on the same page would never start.
 */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  turnstileLoad ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script")
    const fail = () => {
      // Let the next widget try again.
      turnstileLoad = null
      script.remove()
      reject(new Error("Turnstile failed to load."))
    }
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : fail()
    script.onerror = fail
    document.head.appendChild(script)
  })
  return turnstileLoad
}

export interface TurnstileWidgetProps {
  /** Called with a fresh token; send it as `X-Turnstile-Token`. */
  onToken: (token: string) => void
  /** The token expired; clear it and wait for a new one. */
  onExpire?: () => void
  /** The challenge failed to load or run. */
  onError?: () => void
  className?: string
}

/**
 * Cloudflare Turnstile anti-bot check for public forms. Loads Cloudflare's
 * script directly (no npm package) and renders one widget.
 */
export function TurnstileWidget({
  onToken,
  onExpire,
  onError,
  className,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  // Keep the latest callbacks without re-rendering the widget.
  const callbacks = useRef({ onToken, onExpire, onError })
  useEffect(() => {
    callbacks.current = { onToken, onExpire, onError }
  }, [onToken, onExpire, onError])

  useEffect(() => {
    let cancelled = false
    let remove: (() => void) | undefined

    loadTurnstile().then(
      (turnstile) => {
        const container = containerRef.current
        if (cancelled || !container) return
        const widgetId = turnstile.render(container, {
          sitekey: getPublicEnv().turnstileSiteKey,
          theme: "auto",
          callback: (token) => callbacks.current.onToken(token),
          "expired-callback": () => callbacks.current.onExpire?.(),
          "error-callback": () => callbacks.current.onError?.(),
        })
        remove = () => turnstile.remove(widgetId)
      },
      () => {
        if (!cancelled) callbacks.current.onError?.()
      }
    )

    return () => {
      cancelled = true
      remove?.()
    }
  }, [])

  return <div ref={containerRef} className={className} />
}
