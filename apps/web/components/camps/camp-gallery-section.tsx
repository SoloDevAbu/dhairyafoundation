import Image from "next/image"

import { AspectRatio } from "@workspace/ui/components/aspect-ratio"
import { Card } from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import { CAMP_GALLERY } from "@/lib/camps-content"

export function CampGallerySection() {
  return (
    <section aria-labelledby="camp-gallery-title" className="border-t bg-blush">
      <div className="mx-auto max-w-7xl px-4 pt-12 pb-14 sm:px-6 lg:pt-16 lg:pb-20">
        <SectionHeading
          id="camp-gallery-title"
          eyebrow="Camp Gallery"
          title="Moments from Recent Drives"
          align="center"
        />

        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CAMP_GALLERY.map((photo) => (
            <li key={photo.title}>
              <Card className="h-full gap-0 overflow-hidden py-0">
                <figure>
                  <AspectRatio ratio={4 / 3}>
                    <Image
                      src={photo.src}
                      alt={photo.alt}
                      fill
                      sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                      className="object-cover transition-transform duration-500 hover:scale-105"
                    />
                  </AspectRatio>
                  <figcaption className="px-5 py-4">
                    <span className="block font-semibold">{photo.title}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {photo.caption}
                    </span>
                  </figcaption>
                </figure>
              </Card>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
