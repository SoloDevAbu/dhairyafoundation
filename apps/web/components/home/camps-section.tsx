import Image from "next/image"
import Link from "next/link"
import { IconArrowRight, IconDropletFilled } from "@tabler/icons-react"

import { AspectRatio } from "@workspace/ui/components/aspect-ratio"
import { Button } from "@workspace/ui/components/button"
import { Card } from "@workspace/ui/components/card"

import { FEATURED_CAMP, UPCOMING_CAMPS } from "@/lib/site-content"

import { CampCard } from "./camp-card"
import { SectionHeading } from "./section-heading"

type CampsSectionProps = {
  /** Optional featured campaign photo in apps/web/public. */
  featuredImageSrc?: string
}

export function CampsSection({ featuredImageSrc }: CampsSectionProps) {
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

        <Card className="mt-8 grid gap-0 rounded-2xl py-0 md:grid-cols-[2fr_3fr]">
          <div className="flex flex-col justify-center p-6 sm:p-8">
            <p className="text-xs font-semibold text-primary">
              {FEATURED_CAMP.eyebrow}
            </p>
            <h3 className="mt-2 max-w-xs text-2xl font-bold tracking-tight text-balance">
              {FEATURED_CAMP.title}
            </h3>
            <p className="mt-3 text-sm text-muted-foreground">
              {FEATURED_CAMP.description}
            </p>
            <Button
              asChild
              size="lg"
              className="mt-6 h-10 w-full px-4 sm:w-fit"
            >
              <Link href="#camps">
                Pre-Register Now
                <IconArrowRight aria-hidden />
              </Link>
            </Button>
          </div>
          <AspectRatio ratio={16 / 10}>
            {featuredImageSrc ? (
              <Image
                src={featuredImageSrc}
                alt={FEATURED_CAMP.title}
                fill
                sizes="(min-width: 768px) 60vw, 100vw"
                className="object-cover"
              />
            ) : (
              <div
                aria-hidden
                className="absolute inset-0 grid place-items-center bg-[linear-gradient(135deg,oklch(0.93_0.04_20),oklch(0.85_0.08_20))]"
              >
                <IconDropletFilled className="size-20 fill-primary/20 text-primary/50" />
              </div>
            )}
          </AspectRatio>
        </Card>

        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {UPCOMING_CAMPS.map((camp) => (
            <li key={camp.name}>
              <CampCard camp={camp} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
