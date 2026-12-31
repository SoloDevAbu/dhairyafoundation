import Link from "next/link"

import { Button } from "@workspace/ui/components/button"

import { HERO_SLIDES, SOCIAL_LINKS } from "@/lib/site-content"

import { HeroCarousel } from "./hero-carousel"

export function HeroSection() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate overflow-hidden bg-charcoal text-white"
    >
      <HeroCarousel slides={HERO_SLIDES} />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-black/65 via-black/55 to-black/70"
      />

      <ul
        aria-label="Social links"
        className="absolute top-1/2 left-4 z-30 hidden -translate-y-1/2 flex-col items-center gap-5 md:flex"
      >
        {SOCIAL_LINKS.map(({ label, href, icon: Icon }) => (
          <li key={label}>
            <a
              href={href}
              aria-label={`Dhairya Foundation on ${label}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-white/80 transition-colors hover:text-white"
            >
              <Icon className="size-5" aria-hidden />
            </a>
          </li>
        ))}
        <li aria-hidden className="h-12 w-px bg-white/40" />
      </ul>

      <div className="relative z-20 mx-auto flex max-w-4xl flex-col items-center px-4 pt-16 pb-32 text-center sm:px-6 sm:pt-24 sm:pb-40 lg:pt-28 lg:pb-44">
        <p className="text-xs font-semibold tracking-wide text-white/90 sm:text-sm">
          Save Lives Together · NBTC-Aligned Blood Network
        </p>
        <h1
          id="hero-title"
          className="mt-4 text-4xl font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl"
        >
          Your blood can save a life
        </h1>
        <p className="mt-5 max-w-2xl text-sm text-pretty text-white/85 sm:text-base lg:text-lg">
          One voluntary donation helps up to three patients in critical need.
          Join 48,000+ verified Indian donors or request verified blood units
          across 28 cities.
        </p>
        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Button asChild size="lg" className="h-11 px-6">
            <Link href="/become-donor">Become a Donor</Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="h-11 border-white bg-white px-6 text-neutral-900 hover:bg-white/90 hover:text-neutral-900 dark:border-white dark:bg-white dark:hover:bg-white/90"
          >
            <Link href="/request-blood">Request Blood</Link>
          </Button>
        </div>
      </div>
    </section>
  )
}
