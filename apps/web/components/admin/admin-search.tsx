"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { IconLoader2, IconSearch, IconX } from "@tabler/icons-react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@workspace/ui/components/input-group"
import { cn } from "@workspace/ui/lib/utils"

/** Wait this long after the last key press before searching. */
const SEARCH_DELAY_MS = 350

/**
 * Search box for admin lists, built from the shadcn InputGroup. The search
 * lives in the URL (`?q=`), so the server filters the list and the result can
 * be bookmarked. Results update as you type; clearing the box (✕, Escape, or
 * deleting the text) shows the whole list again. Other filters are kept and
 * the page goes back to 1.
 */
export function AdminSearch({
  placeholder,
  label,
  param = "q",
  className,
}: {
  placeholder: string
  /** Accessible name, e.g. "Search users by name, email or phone". */
  label: string
  /** URL parameter that holds the search text. */
  param?: string
  className?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const current = searchParams.get(param) ?? ""

  const [value, setValue] = React.useState(current)
  const [seen, setSeen] = React.useState(current)
  const [sent, setSent] = React.useState(current)
  const [isPending, startTransition] = React.useTransition()
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  // The URL changed without us (a "Clear filters" link, the back button):
  // show what the URL says. Not when it is the search we just sent, so text
  // typed while the list loads is kept.
  if (current !== seen) {
    setSeen(current)
    if (current !== sent) setValue(current)
  }

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  const search = (text: string) => {
    if (timer.current) clearTimeout(timer.current)
    const q = text.trim()
    if (q === current) return
    setSent(q)

    const params = new URLSearchParams(searchParams.toString())
    if (q) params.set(param, q)
    else params.delete(param)
    params.delete("page")
    const qs = params.toString()
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    })
  }

  const clear = () => {
    setValue("")
    search("")
  }

  return (
    <form
      role="search"
      className={cn("w-full", className)}
      onSubmit={(event) => {
        event.preventDefault()
        search(value)
      }}
    >
      <InputGroup className="h-10 bg-background">
        <InputGroupAddon>
          {isPending ? (
            <IconLoader2 className="animate-spin" aria-hidden />
          ) : (
            <IconSearch aria-hidden />
          )}
        </InputGroupAddon>
        <InputGroupInput
          // "text", not "search": the browser's own ✕ would sit next to ours.
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          name={param}
          placeholder={placeholder}
          aria-label={label}
          value={value}
          onChange={(event) => {
            const next = event.target.value
            setValue(next)
            if (timer.current) clearTimeout(timer.current)
            timer.current = setTimeout(() => search(next), SEARCH_DELAY_MS)
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && value) {
              event.preventDefault()
              clear()
            }
          }}
        />
        {value ? (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label="Clear search"
              onClick={clear}
            >
              <IconX aria-hidden />
            </InputGroupButton>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      <span className="sr-only" aria-live="polite">
        {isPending ? "Searching…" : ""}
      </span>
    </form>
  )
}
