"use client"

import Script from "next/script"
import { useCallback, useEffect, useRef, useState } from "react"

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
  const [scriptReady, setScriptReady] = useState(
    () => typeof window !== "undefined" && Boolean(window.turnstile)
  )

  // Keep the latest callbacks without re-rendering the widget.
  const callbacks = useRef({ onToken, onExpire, onError })
  useEffect(() => {
    callbacks.current = { onToken, onExpire, onError }
  }, [onToken, onExpire, onError])

  const handleReady = useCallback(() => setScriptReady(true), [])

  useEffect(() => {
    const container = containerRef.current
    const turnstile = window.turnstile
    if (!scriptReady || !container || !turnstile) return

    const widgetId = turnstile.render(container, {
      sitekey: getPublicEnv().turnstileSiteKey,
      theme: "auto",
      callback: (token) => callbacks.current.onToken(token),
      "expired-callback": () => callbacks.current.onExpire?.(),
      "error-callback": () => callbacks.current.onError?.(),
    })

    return () => {
      turnstile.remove(widgetId)
    }
  }, [scriptReady])

  return (
    <>
      <Script
        src={TURNSTILE_SCRIPT_SRC}
        strategy="afterInteractive"
        onReady={handleReady}
        onError={() => callbacks.current.onError?.()}
      />
      <div ref={containerRef} className={className} />
    </>
  )
}
