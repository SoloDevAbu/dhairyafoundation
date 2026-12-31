import Image from "next/image"
import Link from "next/link"
import { IconPlayerPlayFilled } from "@tabler/icons-react"

import { AspectRatio } from "@workspace/ui/components/aspect-ratio"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"

import { SectionEyebrow } from "@/components/home/section-heading"
import { ABOUT_IMAGES, NETWORK } from "@/lib/about-content"
import { SOCIAL_LINKS } from "@/lib/site-content"

const youtube = SOCIAL_LINKS.find((link) => link.label === "YouTube")

export function NetworkSection() {
  return (
    <section aria-labelledby="network-title" className="border-t bg-blush">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <div className="relative pb-16 pl-10 sm:pb-20 sm:pl-16 lg:order-2">
          <AspectRatio ratio={4 / 3} className="overflow-hidden rounded-2xl">
            <Image
              src={ABOUT_IMAGES.networkMain.src}
              alt={ABOUT_IMAGES.networkMain.alt}
              fill
              sizes="(min-width: 1024px) 45vw, 90vw"
              className="object-cover"
            />
          </AspectRatio>
          <div className="absolute bottom-0 left-0 w-1/2 overflow-hidden rounded-2xl border-4 border-background shadow-lg">
            <AspectRatio ratio={4 / 3}>
              <Image
                src={ABOUT_IMAGES.networkSecondary.src}
                alt={ABOUT_IMAGES.networkSecondary.alt}
                fill
                sizes="(min-width: 1024px) 25vw, 50vw"
                className="object-cover"
              />
            </AspectRatio>
          </div>
        </div>

        <div className="lg:order-1">
          <SectionEyebrow>{NETWORK.eyebrow}</SectionEyebrow>
          <h2
            id="network-title"
            className="mt-2 text-2xl font-bold tracking-tight text-balance sm:text-3xl"
          >
            {NETWORK.title}
          </h2>
          <p className="mt-4 text-sm text-muted-foreground sm:text-base">
            {NETWORK.description}
          </p>

          <ul className="mt-6 grid gap-4">
            {NETWORK.features.map(({ title, description, icon: Icon }) => (
              <li key={title}>
                <Card>
                  <CardContent className="flex items-start gap-4">
                    <span
                      aria-hidden
                      className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary-container text-primary"
                    >
                      <Icon className="size-5" />
                    </span>
                    <div>
                      <h3 className="font-semibold">{title}</h3>
                      <p className="mt-1 text-muted-foreground">
                        {description}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Button asChild size="lg" className="h-11 px-6">
              <Link href="/#camps">About More</Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="lg"
              className="h-11 gap-3 px-2"
            >
              <a
                href={youtube?.href ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground">
                  <IconPlayerPlayFilled className="size-4" aria-hidden />
                </span>
                Intro Video
              </a>
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
