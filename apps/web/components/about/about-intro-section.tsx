import Image from "next/image"
import Link from "next/link"
import { IconCircleCheckFilled } from "@tabler/icons-react"

import { AspectRatio } from "@workspace/ui/components/aspect-ratio"
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { Button } from "@workspace/ui/components/button"
import { Progress } from "@workspace/ui/components/progress"

import { SectionEyebrow } from "@/components/home/section-heading"
import { ABOUT_IMAGES, ABOUT_INTRO } from "@/lib/about-content"

export function AboutIntroSection() {
  const { metric, signature } = ABOUT_INTRO

  return (
    <section aria-labelledby="about-intro-title" className="bg-blush">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <div className="relative pr-10 pb-16 sm:pr-16 sm:pb-20">
          <AspectRatio ratio={4 / 3} className="overflow-hidden rounded-2xl">
            <Image
              src={ABOUT_IMAGES.introMain.src}
              alt={ABOUT_IMAGES.introMain.alt}
              fill
              sizes="(min-width: 1024px) 45vw, 90vw"
              className="object-cover"
            />
          </AspectRatio>
          <div className="absolute right-0 bottom-0 w-1/2 overflow-hidden rounded-2xl border-4 border-background shadow-lg">
            <AspectRatio ratio={4 / 3}>
              <Image
                src={ABOUT_IMAGES.introSecondary.src}
                alt={ABOUT_IMAGES.introSecondary.alt}
                fill
                sizes="(min-width: 1024px) 25vw, 50vw"
                className="object-cover"
              />
            </AspectRatio>
          </div>
        </div>

        <div>
          <SectionEyebrow>{ABOUT_INTRO.eyebrow}</SectionEyebrow>
          <h2
            id="about-intro-title"
            className="mt-2 text-2xl font-bold tracking-tight text-balance sm:text-3xl"
          >
            {ABOUT_INTRO.title}
          </h2>
          <p className="mt-4 text-sm text-muted-foreground sm:text-base">
            {ABOUT_INTRO.description}
          </p>

          <div className="mt-6">
            <div className="flex items-center justify-between text-sm font-semibold">
              <span id="retention-label">{metric.label}</span>
              <span className="text-primary">{metric.value}%</span>
            </div>
            <Progress
              value={metric.value}
              aria-labelledby="retention-label"
              className="mt-2 h-2"
            />
          </div>

          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {ABOUT_INTRO.points.map((point) => (
              <li
                key={point}
                className="flex items-center gap-2 text-sm font-medium"
              >
                <IconCircleCheckFilled
                  className="size-5 shrink-0 text-primary"
                  aria-hidden
                />
                {point}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-col gap-6 sm:flex-row sm:items-center">
            <Button asChild size="lg" className="h-11 px-6">
              <Link href="/#how-it-works">Explore More</Link>
            </Button>
            <div className="flex items-center gap-3">
              <Avatar className="size-11">
                <AvatarFallback className="bg-primary-container font-semibold text-primary">
                  RM
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="text-sm font-semibold">{signature.name}</p>
                <p className="text-xs text-muted-foreground">
                  {signature.role}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
