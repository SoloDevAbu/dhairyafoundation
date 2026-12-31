"use client"

import { useEffect, useRef, type ComponentPropsWithoutRef } from "react"
import {
  useInView,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

interface NumberTickerProps extends ComponentPropsWithoutRef<"span"> {
  value: number
  startValue?: number
  direction?: "up" | "down"
  /** Seconds to wait after the number scrolls into view. */
  delay?: number
  decimalPlaces?: number
  /** BCP 47 locale used to group digits, e.g. "en-IN" for 1,24,650. */
  locale?: string
}

function formatNumber(number: number, locale: string, decimalPlaces: number) {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).format(Number(number.toFixed(decimalPlaces)))
}

/**
 * Counts up to `value` when scrolled into view. The final value is rendered on
 * the server (for search engines and no-JS visitors) and announced once to
 * screen readers; the animation is skipped for users who prefer reduced motion.
 */
export function NumberTicker({
  value,
  startValue = 0,
  direction = "up",
  delay = 0,
  className,
  decimalPlaces = 0,
  locale = "en-US",
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduceMotion = useReducedMotion()
  const from = direction === "down" ? value : startValue
  const to = direction === "down" ? startValue : value
  const motionValue = useMotionValue(from)
  const springValue = useSpring(motionValue, { damping: 60, stiffness: 100 })
  const isInView = useInView(ref, { once: true, margin: "0px" })

  const final = formatNumber(to, locale, decimalPlaces)

  useEffect(() => {
    if (!isInView || reduceMotion) return
    if (ref.current) {
      ref.current.textContent = formatNumber(from, locale, decimalPlaces)
    }
    const timer = setTimeout(() => motionValue.set(to), delay * 1000)
    return () => clearTimeout(timer)
  }, [
    isInView,
    reduceMotion,
    motionValue,
    from,
    to,
    delay,
    locale,
    decimalPlaces,
  ])

  useEffect(
    () =>
      springValue.on("change", (latest: number) => {
        if (ref.current) {
          ref.current.textContent = formatNumber(latest, locale, decimalPlaces)
        }
      }),
    [springValue, locale, decimalPlaces]
  )

  return (
    <span className={cn("inline-block tabular-nums", className)} {...props}>
      <span ref={ref} aria-hidden>
        {final}
      </span>
      <span className="sr-only">{final}</span>
    </span>
  )
}
