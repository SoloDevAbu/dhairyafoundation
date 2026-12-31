import Image from "next/image"
import Link from "next/link"
import {
  IconBuildingHospital,
  IconCalendarEvent,
  IconMapPin,
  IconUsers,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Card } from "@workspace/ui/components/card"

import { SectionEyebrow } from "@/components/home/section-heading"
import {
  campDateLabel,
  campDescription,
  campStart,
  type Camp,
} from "@/lib/camps"
import { CAMP_REGISTER_HREF, CAMPS_IMAGES } from "@/lib/camps-content"

export function FeaturedDriveSection({ camp }: { camp: Camp }) {
  return (
    <section aria-labelledby="featured-drive-title" className="bg-blush">
      <div className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:pt-16">
        <Card className="grid gap-0 overflow-hidden rounded-2xl py-0 shadow-lg md:grid-cols-2">
          {/* Fills its column edge to edge and stretches to the text's height. */}
          <div className="relative aspect-4/3 md:aspect-auto md:min-h-96">
            <Image
              src={CAMPS_IMAGES.featured.src}
              alt={CAMPS_IMAGES.featured.alt}
              fill
              sizes="(min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          </div>

          <div className="flex flex-col justify-center p-6 sm:p-8 lg:p-10">
            <SectionEyebrow>Featured Drive</SectionEyebrow>
            <h2
              id="featured-drive-title"
              className="mt-3 text-2xl font-bold tracking-tight text-balance sm:text-3xl"
            >
              {camp.name}
            </h2>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
              {campDescription(camp)}
            </p>

            <ul className="mt-5 grid gap-2 text-sm">
              <li className="flex items-center gap-2">
                <IconCalendarEvent
                  className="size-4 shrink-0 text-primary"
                  aria-hidden
                />
                <time dateTime={campStart(camp)}>{campDateLabel(camp)}</time>
              </li>
              <li className="flex items-center gap-2">
                <IconMapPin
                  className="size-4 shrink-0 text-primary"
                  aria-hidden
                />
                <address className="not-italic">
                  {camp.venue}, {camp.city}
                </address>
              </li>
              <li className="flex items-center gap-2">
                <IconBuildingHospital
                  className="size-4 shrink-0 text-primary"
                  aria-hidden
                />
                Partner: {camp.partner}
              </li>
              <li className="flex items-center gap-2">
                <IconUsers
                  className="size-4 shrink-0 text-primary"
                  aria-hidden
                />
                {camp.slotsTotal.toLocaleString("en-IN")} donor slots
              </li>
            </ul>

            <Button
              asChild
              size="lg"
              className="mt-6 h-11 w-full px-6 font-semibold tracking-wide uppercase sm:w-fit"
            >
              <Link href={CAMP_REGISTER_HREF}>Pre-Register Slot</Link>
            </Button>
          </div>
        </Card>
      </div>
    </section>
  )
}
