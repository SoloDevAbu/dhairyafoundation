import Image from "next/image"
import Link from "next/link"
import { IconCalendarEvent, IconMapPin } from "@tabler/icons-react"

import { AspectRatio } from "@workspace/ui/components/aspect-ratio"
import { Button } from "@workspace/ui/components/button"
import { Card } from "@workspace/ui/components/card"
import { Progress } from "@workspace/ui/components/progress"

import { SectionEyebrow } from "@/components/home/section-heading"
import {
  CAMP_REGISTER_HREF,
  CAMPS_IMAGES,
  FEATURED_DRIVE,
} from "@/lib/camps-content"

export function FeaturedDriveSection() {
  const percent = Math.round(
    (FEATURED_DRIVE.slotsReserved / FEATURED_DRIVE.slotsTotal) * 100
  )
  const slotsLabel = `${FEATURED_DRIVE.slotsReserved} of ${FEATURED_DRIVE.slotsTotal} Donor Slots Reserved`

  return (
    <section aria-labelledby="featured-drive-title" className="bg-blush">
      <div className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:pt-16">
        <Card className="grid gap-0 overflow-hidden rounded-2xl py-0 shadow-lg md:grid-cols-2">
          <div className="p-3 md:p-4">
            <AspectRatio
              ratio={4 / 3}
              className="overflow-hidden rounded-xl md:h-full"
            >
              <Image
                src={CAMPS_IMAGES.featured.src}
                alt={CAMPS_IMAGES.featured.alt}
                fill
                sizes="(min-width: 768px) 50vw, 100vw"
                className="object-cover"
              />
            </AspectRatio>
          </div>

          <div className="flex flex-col justify-center px-5 pb-6 sm:px-8 md:py-8">
            <SectionEyebrow>{FEATURED_DRIVE.eyebrow}</SectionEyebrow>
            <h2
              id="featured-drive-title"
              className="mt-3 text-2xl font-bold tracking-tight text-balance sm:text-3xl"
            >
              {FEATURED_DRIVE.title}
            </h2>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
              {FEATURED_DRIVE.description}
            </p>

            <div className="mt-6">
              <div className="flex items-center justify-between gap-4 text-xs font-semibold">
                <span>{slotsLabel}</span>
                <span className="text-primary">{percent}%</span>
              </div>
              <Progress
                value={percent}
                aria-label={slotsLabel}
                className="mt-2 h-1.5"
              />
            </div>

            <ul className="mt-5 grid gap-2 text-sm">
              <li className="flex items-center gap-2">
                <IconCalendarEvent
                  className="size-4 shrink-0 text-primary"
                  aria-hidden
                />
                <time dateTime={FEATURED_DRIVE.startDate}>
                  {FEATURED_DRIVE.dateLabel}
                </time>
              </li>
              <li className="flex items-center gap-2">
                <IconMapPin
                  className="size-4 shrink-0 text-primary"
                  aria-hidden
                />
                <address className="not-italic">
                  {FEATURED_DRIVE.venue}, {FEATURED_DRIVE.city}
                </address>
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
