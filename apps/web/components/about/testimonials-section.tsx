import { IconQuote } from "@tabler/icons-react"

import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { Card, CardContent, CardHeader } from "@workspace/ui/components/card"
import { Marquee } from "@workspace/ui/components/marquee"

import { SectionHeading } from "@/components/home/section-heading"
import { TESTIMONIALS, type Testimonial } from "@/lib/about-content"

const initials = (name: string) =>
  name
    .replace(/^Dr\.\s*/, "")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)

function TestimonialCard({ item }: { item: Testimonial }) {
  return (
    <Card className="w-72 sm:w-80">
      <CardHeader className="flex items-center gap-3">
        <Avatar className="size-11">
          <AvatarFallback className="bg-primary-container font-semibold text-primary">
            {initials(item.name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{item.name}</p>
          <p className="text-xs text-muted-foreground">{item.role}</p>
        </div>
        <IconQuote className="size-7 text-primary/25" aria-hidden />
      </CardHeader>
      <CardContent>
        <p className="text-muted-foreground">&ldquo;{item.quote}&rdquo;</p>
      </CardContent>
    </Card>
  )
}

const half = Math.ceil(TESTIMONIALS.length / 2)
const firstRow = TESTIMONIALS.slice(0, half)
const secondRow = TESTIMONIALS.slice(half)

export function TestimonialsSection() {
  return (
    <section
      aria-labelledby="testimonials-title"
      className="overflow-hidden border-t bg-blush py-14 lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          id="testimonials-title"
          eyebrow="Testimonials"
          title="Why People Love Us"
          description="Donors, families and hospital partners on working with our coordination desk."
          align="center"
        />
      </div>

      {/* Screen readers get each testimonial once; the moving copies below are decorative. */}
      <ul className="sr-only">
        {TESTIMONIALS.map((item) => (
          <li key={item.name + item.role}>
            <blockquote>
              &ldquo;{item.quote}&rdquo; — {item.name}, {item.role}
            </blockquote>
          </li>
        ))}
      </ul>

      <div
        aria-hidden
        className="relative mt-10 flex flex-col gap-2 [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
      >
        <Marquee pauseOnHover className="[--duration:35s]">
          {firstRow.map((item) => (
            <TestimonialCard key={item.name + item.role} item={item} />
          ))}
        </Marquee>
        <Marquee reverse pauseOnHover className="[--duration:35s]">
          {secondRow.map((item) => (
            <TestimonialCard key={item.name + item.role} item={item} />
          ))}
        </Marquee>
      </div>
    </section>
  )
}
