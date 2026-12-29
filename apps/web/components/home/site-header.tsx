"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  IconAsterisk,
  IconChevronDown,
  IconDropletFilled,
  IconHeart,
  IconLogout,
  IconMenu2,
  IconPhone,
  IconUserCircle,
  IconX,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { cn } from "@workspace/ui/lib/utils"

import { AccountMenu } from "@/components/account/account-menu"
import { useHeaderAccount } from "@/lib/auth/use-header-account"
import {
  isNavGroup,
  LOGIN_HREF,
  NAV_ITEMS,
  SITE,
  type NavGroup,
} from "@/lib/site-content"
import { createClient } from "@/lib/supabase/client"

const NAV_ITEM_CLASS =
  "inline-flex items-center gap-1 rounded-md px-2.5 py-2 text-sm font-medium whitespace-nowrap text-foreground/80 transition-colors hover:text-primary"

const MOBILE_LINK_CLASS =
  "block rounded-md px-3 py-2.5 text-sm font-medium hover:bg-accent"

/** A top-level nav entry that opens a short list of related pages. */
function NavGroupMenu({
  group,
  pathname,
}: {
  group: NavGroup
  pathname: string
}) {
  const active = group.children.some((link) => link.href === pathname)
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        className={cn(
          NAV_ITEM_CLASS,
          "outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-primary",
          active && "text-primary"
        )}
      >
        {group.label}
        <IconChevronDown className="size-3.5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 p-1.5">
        {group.children.map((link) => (
          <DropdownMenuItem key={link.href} asChild className="p-0">
            <Link
              href={link.href}
              aria-current={link.href === pathname ? "page" : undefined}
              className={cn(
                "grid gap-0.5 rounded-md px-3 py-2",
                link.href === pathname && "bg-accent"
              )}
            >
              <span
                className={cn(
                  "text-sm font-medium",
                  link.href === pathname && "text-primary"
                )}
              >
                {link.label}
              </span>
              {link.description ? (
                <span className="text-xs text-muted-foreground">
                  {link.description}
                </span>
              ) : null}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function SiteHeader() {
  const [open, setOpen] = React.useState(false)
  const pathname = usePathname()
  const router = useRouter()
  const session = useHeaderAccount()

  async function handleSignOut(where: "this-device" | "all-devices") {
    setOpen(false)
    const { auth } = createClient()
    let target = "/"
    if (where === "all-devices") {
      const { error } = await auth.signOut({ scope: "global" })
      if (error) target = "/login?error=signout"
    }
    // Also the fallback when the server could not be reached.
    await auth.signOut({ scope: "local" })
    router.push(target)
    router.refresh()
  }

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
            href={SITE.helplineHref}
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
            {NAV_ITEMS.map((item) =>
              isNavGroup(item) ? (
                <li key={item.label}>
                  <NavGroupMenu group={item} pathname={pathname} />
                </li>
              ) : (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={item.href === pathname ? "page" : undefined}
                    className={cn(
                      NAV_ITEM_CLASS,
                      item.href === pathname && "text-primary"
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              )
            )}
          </ul>

          <div className="flex shrink-0 items-center gap-2">
            {session.status === "signed-in" ? (
              <AccountMenu
                name={session.account.name}
                phone={session.account.phone}
                email={session.account.email}
                photo={session.account.photo}
                onSignOut={handleSignOut}
              />
            ) : session.status === "signed-out" ? (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="hidden sm:inline-flex"
              >
                <Link href={LOGIN_HREF}>Login / Sign up</Link>
              </Button>
            ) : (
              <span className="hidden size-12 sm:block" aria-hidden />
            )}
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
            {NAV_ITEMS.map((item) =>
              isNavGroup(item) ? (
                <li key={item.label} className="mt-2">
                  <p className="px-3 pt-1 pb-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    {item.label}
                  </p>
                  <ul>
                    {item.children.map((link) => (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          onClick={() => setOpen(false)}
                          aria-current={
                            link.href === pathname ? "page" : undefined
                          }
                          className={cn(
                            MOBILE_LINK_CLASS,
                            link.href === pathname && "text-primary"
                          )}
                        >
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ) : (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    aria-current={item.href === pathname ? "page" : undefined}
                    className={cn(
                      MOBILE_LINK_CLASS,
                      item.href === pathname && "text-primary"
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              )
            )}
            <li className="mt-2 grid gap-2 sm:hidden">
              {session.status === "signed-in" ? (
                <>
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="w-full"
                  >
                    <Link href="/profile" onClick={() => setOpen(false)}>
                      <IconUserCircle aria-hidden />
                      My Profile
                    </Link>
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full"
                    onClick={() => handleSignOut("this-device")}
                  >
                    <IconLogout aria-hidden />
                    Sign Out
                  </Button>
                </>
              ) : (
                <Button asChild variant="outline" size="lg" className="w-full">
                  <Link href={LOGIN_HREF} onClick={() => setOpen(false)}>
                    <IconUserCircle aria-hidden />
                    Login / Sign up
                  </Link>
                </Button>
              )}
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
