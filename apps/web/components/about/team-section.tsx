import Image from "next/image"

import { AspectRatio } from "@workspace/ui/components/aspect-ratio"
import { Card, CardContent } from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import { TEAM } from "@/lib/about-content"

export function TeamSection() {
  return (
    <section aria-labelledby="team-title" className="border-t bg-blush">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="team-title"
          eyebrow="Our Volunteers"
          title="Volunteers Our Precious Assets"
          align="center"
        />
        <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {TEAM.map((member) => (
            <li key={member.name}>
              <Card className="group gap-0 py-0">
                <AspectRatio ratio={4 / 5} className="overflow-hidden">
                  <Image
                    src={member.photo}
                    alt={`Portrait of ${member.name}, ${member.role}`}
                    fill
                    sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </AspectRatio>
                <CardContent className="py-5 text-center">
                  <h3 className="text-lg font-semibold">{member.name}</h3>
                  <p className="mt-0.5 text-muted-foreground">{member.role}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
