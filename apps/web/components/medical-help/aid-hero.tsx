import Link from "next/link"
import {
  IconBrandWhatsapp,
  IconFileDescription,
  IconPhone,
} from "@tabler/icons-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"

import { SITE, SOCIAL_LINKS } from "@/lib/site-content"

import { AidTrackCard } from "./aid-track-card"

const whatsapp = SOCIAL_LINKS.find((link) => link.label === "WhatsApp")

export function AidHero() {
  return (
    <section
      aria-labelledby="aid-title"
      className="bg-charcoal text-charcoal-foreground"
    >
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16 lg:py-20">
        <div>
          <Badge className="h-auto px-3 py-1 text-xs">
            Medical Emergency Aid · Direct Hospital Payment
          </Badge>
          <h1
            id="aid-title"
            className="mt-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl lg:text-5xl"
          >
            Urgent financial help for critical hospital treatment
          </h1>
          <p className="mt-4 max-w-2xl text-charcoal-foreground/80 sm:text-lg">
            When a family faces sudden surgery, ICU care, or life-saving
            treatment they cannot afford, Dhairya Foundation steps in after
            quick verification and pays the hospital directly.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-11 px-5">
              <a href={SITE.helplineHref}>
                <IconPhone aria-hidden />
                Call Helpline Now
              </a>
            </Button>
            <Button
              asChild
              size="lg"
              className="h-11 bg-success px-5 text-white hover:bg-success/90"
            >
              <a
                href={whatsapp?.href ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
              >
                <IconBrandWhatsapp aria-hidden />
                WhatsApp Us
              </a>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-11 border-white bg-white px-5 text-neutral-900 hover:bg-white/90 hover:text-neutral-900 dark:border-white dark:bg-white dark:hover:bg-white/90"
            >
              <Link href="#apply">
                <IconFileDescription aria-hidden />
                Apply Online
              </Link>
            </Button>
          </div>
        </div>
        <div className="text-foreground">
          <AidTrackCard />
        </div>
      </div>
    </section>
  )
}
