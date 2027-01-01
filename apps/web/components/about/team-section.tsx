import Image from "next/image"

import { Card, CardContent } from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import { TEAM } from "@/lib/about-content"

export function TeamSection() {
  return (
    <section aria-labelledby="team-title" className="border-t bg-blush">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="team-title"
          eyebrow="Our Team"
          title="The People Behind the Foundation"
          align="center"
        />
        <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {TEAM.map((member) => (
            <li key={member.name}>
              <Card className="h-full py-8">
                <CardContent className="text-center">
                  <Image
                    src={member.photo}
                    alt={`Portrait of ${member.name}, ${member.role}`}
                    width={208}
                    height={208}
                    className="mx-auto size-52 rounded-full object-cover ring-4 ring-primary-container"
                  />
                  <h3 className="mt-6 text-lg font-semibold">{member.name}</h3>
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
