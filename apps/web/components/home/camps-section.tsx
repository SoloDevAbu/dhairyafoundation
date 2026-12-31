import Image from "next/image"
import Link from "next/link"
import {
  IconArrowRight,
  IconCalendarEvent,
  IconMapPin,
} from "@tabler/icons-react"

import { AspectRatio } from "@workspace/ui/components/aspect-ratio"
import { Button } from "@workspace/ui/components/button"
import { Card } from "@workspace/ui/components/card"

import { NoCampsNotice } from "@/components/camps/no-camps-notice"
import {
  campDateLabel,
  campDescription,
  campStart,
  type Camp,
} from "@/lib/camps"
import { CAMPS_IMAGES } from "@/lib/camps-content"

import { CampCard } from "./camp-card"
import { SectionHeading } from "./section-heading"

export function CampsSection({ camps }: { camps: Camp[] }) {
  // The featured camp, or the next one when none is featured.
  const main = camps.find((c) => c.featured) ?? camps[0]
  const others = camps.filter((c) => c !== main).slice(0, 3)

  return (
    <section
      id="camps"
      aria-labelledby="camps-title"
      className="scroll-mt-28 border-t bg-blush"
    >
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="camps-title"
          title="Upcoming Blood Donation Camps"
          description="Walk in or pre-register for a 30-minute slot at a verified camp near you."
          action={{ label: "View All Camps", href: "/camps" }}
        />

        {main ? (
          <Card className="mt-8 grid gap-0 overflow-hidden rounded-2xl py-0 md:grid-cols-[2fr_3fr]">
            <div className="flex flex-col justify-center p-6 sm:p-8">
              <p className="text-xs font-semibold text-primary">
                {main.featured ? "Featured Camp" : "Next Camp"} · {main.city}
              </p>
              <h3 className="mt-2 max-w-xs text-2xl font-bold tracking-tight text-balance">
                {main.name}
              </h3>
              <p className="mt-3 text-sm text-muted-foreground">
                {campDescription(main)}
              </p>
              <Button
                asChild
                size="lg"
                className="mt-6 h-10 w-full px-4 sm:w-fit"
              >
                <Link href="/camps">
                  Pre-Register Now
                  <IconArrowRight aria-hidden />
                </Link>
              </Button>
            </div>
            <AspectRatio ratio={16 / 10} className="md:h-full">
              <Image
                src={CAMPS_IMAGES.home.src}
                alt={CAMPS_IMAGES.home.alt}
                fill
                sizes="(min-width: 768px) 60vw, 100vw"
                className="object-cover"
              />
              <div
                aria-hidden
                className="absolute inset-0 bg-linear-to-t from-black/60 via-black/10 to-transparent"
              />
              <ul className="absolute inset-x-4 bottom-4 flex flex-wrap gap-2 text-xs font-semibold sm:inset-x-6 sm:bottom-6 sm:text-sm">
                <li className="flex items-center gap-1.5 rounded-full bg-background/95 px-3 py-1.5 shadow-sm">
                  <IconCalendarEvent
                    className="size-4 text-primary"
                    aria-hidden
                  />
                  <time dateTime={campStart(main)}>{campDateLabel(main)}</time>
                </li>
                <li className="flex items-center gap-1.5 rounded-full bg-background/95 px-3 py-1.5 shadow-sm">
                  <IconMapPin className="size-4 text-primary" aria-hidden />
                  {main.venue}, {main.city}
                </li>
              </ul>
            </AspectRatio>
          </Card>
        ) : (
          <NoCampsNotice className="mt-8" />
        )}

        {others.length > 0 ? (
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
            {others.map((camp) => (
              <li key={camp.id}>
                <CampCard camp={camp} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  )
}
