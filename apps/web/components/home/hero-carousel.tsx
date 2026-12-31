"use client"

import * as React from "react"
import Image from "next/image"
import Autoplay from "embla-carousel-autoplay"

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@workspace/ui/components/carousel"
import { cn } from "@workspace/ui/lib/utils"

export type HeroSlide = {
  src: string
  alt: string
}

const AUTOPLAY_DELAY_MS = 5000

function subscribeReducedMotion(onStoreChange: () => void) {
  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
  mediaQuery.addEventListener("change", onStoreChange)
  return () => mediaQuery.removeEventListener("change", onStoreChange)
}

const getReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches
const getReducedMotionServer = () => false

type HeroCarouselProps = {
  slides: HeroSlide[]
  className?: string
}

/** Full-bleed background slider for the hero. Place inside a `relative` section. */
export function HeroCarousel({ slides, className }: HeroCarouselProps) {
  const [api, setApi] = React.useState<CarouselApi>()
  const [selectedIndex, setSelectedIndex] = React.useState(0)

  const prefersReducedMotion = React.useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getReducedMotionServer
  )

  const plugins = React.useMemo(
    () =>
      prefersReducedMotion
        ? []
        : [
            Autoplay({
              delay: AUTOPLAY_DELAY_MS,
              stopOnMouseEnter: true,
              stopOnInteraction: false,
              // Pause while hovering anywhere in the hero, not just the slides.
              rootNode: (emblaRoot) =>
                emblaRoot.closest("section") ?? emblaRoot.parentElement,
            }),
          ],
    [prefersReducedMotion]
  )

  React.useEffect(() => {
    if (!api) return
    const onSelect = () => setSelectedIndex(api.selectedScrollSnap())
    onSelect()
    api.on("select", onSelect)
    api.on("reInit", onSelect)
    return () => {
      api.off("select", onSelect)
      api.off("reInit", onSelect)
    }
  }, [api])

  if (slides.length === 0) return null

  return (
    <Carousel
      setApi={setApi}
      opts={{ loop: true }}
      plugins={plugins}
      aria-label="Hero highlights"
      className={cn(
        "absolute inset-0 [&_[data-slot=carousel-content]]:h-full",
        className
      )}
    >
      <CarouselContent className="ml-0 h-full">
        {slides.map((slide, index) => (
          <CarouselItem key={slide.src} className="relative h-full pl-0">
            <Image
              src={slide.src}
              alt={slide.alt}
              fill
              sizes="100vw"
              className="object-cover"
              {...(index === 0 ? { preload: true } : { loading: "lazy" })}
            />
          </CarouselItem>
        ))}
      </CarouselContent>

      {slides.length > 1 ? (
        <>
          <CarouselPrevious className="top-1/2 left-12 z-30 hidden size-10 border-white/30 bg-black/30 text-white hover:bg-black/50 hover:text-white md:inline-flex lg:left-16" />
          <CarouselNext className="top-1/2 right-4 z-30 hidden size-10 border-white/30 bg-black/30 text-white hover:bg-black/50 hover:text-white md:inline-flex lg:right-8" />

          <div
            role="group"
            aria-label="Choose slide"
            className="absolute bottom-22 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 sm:bottom-24"
          >
            {slides.map((slide, index) => {
              const isActive = index === selectedIndex
              return (
                <button
                  key={slide.src}
                  type="button"
                  onClick={() => api?.scrollTo(index)}
                  aria-label={`Show slide ${index + 1} of ${slides.length}`}
                  aria-current={isActive ? "true" : undefined}
                  className="inline-flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <span
                    className={cn(
                      "block h-2 rounded-full transition-all",
                      isActive ? "w-6 bg-white" : "w-2 bg-white/50"
                    )}
                  />
                </button>
              )
            })}
          </div>
        </>
      ) : null}
    </Carousel>
  )
}
