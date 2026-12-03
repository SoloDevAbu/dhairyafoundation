"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  IconAsterisk,
  IconDropletFilled,
  IconHeart,
  IconMenu2,
  IconPhone,
  IconUserCircle,
  IconX,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LOGIN_HREF, NAV_LINKS, SITE } from "@/lib/site-content"

export function SiteHeader() {
  const [open, setOpen] = React.useState(false)
  const pathname = usePathname()

  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  return (
    <header className="sticky top-0 z-50">
      <div className="bg-charcoal text-charcoal-foreground">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <p className="flex min-w-0 items-center gap-2 text-xs font-medium sm:text-sm">
            <IconAsterisk className="size-4 shrink-0" aria-hidden />
            <span className="truncate">
              Emergency Blood? Call Now
              <span className="hidden sm:inline">
                {" "}
                — 24/7 National Coordination Desk
              </span>
            </span>
          </p>
          <a
            href={`tel:${SITE.helpline.replaceAll("-", "")}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1 font-mono text-xs font-semibold text-primary sm:text-sm"
          >
            <IconPhone className="size-3.5" aria-hidden />
            {SITE.helpline}
          </a>
        </div>
      </div>

      <div className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <nav
          aria-label="Main"
          className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6"
        >
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <IconDropletFilled className="size-5" aria-hidden />
            </span>
            <span className="text-lg font-semibold tracking-tight">
              {SITE.name}
            </span>
          </Link>

          <ul className="hidden items-center gap-0.5 xl:flex">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={link.href === pathname ? "page" : undefined}
                  className={cn(
                    "rounded-md px-2.5 py-2 text-sm font-medium whitespace-nowrap text-foreground/80 transition-colors hover:text-primary",
                    link.href === pathname && "text-primary"
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="lg"
              className="hidden sm:inline-flex"
            >
              <Link href={LOGIN_HREF}>Login / Sign up</Link>
            </Button>
            <Button asChild size="lg" className="hidden sm:inline-flex">
              <Link href="/donate">
                <IconHeart aria-hidden />
                Donate Now
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              className="xl:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? (
                <IconX className="size-5" />
              ) : (
                <IconMenu2 className="size-5" />
              )}
            </Button>
          </div>
        </nav>

        <div
          id="mobile-nav"
          hidden={!open}
          className="border-t bg-background xl:hidden"
        >
          <ul className="mx-auto flex max-w-7xl flex-col px-4 py-3 sm:px-6">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "block rounded-md px-3 py-2.5 text-sm font-medium hover:bg-accent",
                    link.href === pathname && "text-primary"
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li className="mt-2 grid gap-2 sm:hidden">
              <Button asChild variant="outline" size="lg" className="w-full">
                <Link href={LOGIN_HREF} onClick={() => setOpen(false)}>
                  <IconUserCircle aria-hidden />
                  Login / Sign up
                </Link>
              </Button>
              <Button asChild size="lg" className="w-full">
                <Link href="/donate" onClick={() => setOpen(false)}>
                  <IconHeart aria-hidden />
                  Donate Now
                </Link>
              </Button>
            </li>
          </ul>
        </div>
      </div>
    </header>
  )
}
