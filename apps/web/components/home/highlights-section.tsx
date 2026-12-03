import { Card, CardContent } from "@workspace/ui/components/card"
import { cn } from "@workspace/ui/lib/utils"

import { HIGHLIGHTS, type Highlight } from "@/lib/site-content"

const HEXAGON =
  "[clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]"

type HighlightsSectionProps = {
  /** Pull the cards up over the section above (used under the home hero). */
  overlap?: boolean
  /** Cards to show; defaults to the home page service highlights. */
  items?: Highlight[]
  /** Accessible name for the section. */
  label?: string
  /** Extra classes for the card list, e.g. a wider max width. */
  className?: string
}

export function HighlightsSection({
  overlap = true,
  items = HIGHLIGHTS,
  label = "Our services",
  className,
}: HighlightsSectionProps) {
  return (
    <section aria-label={label} className="bg-blush">
      <ul
        className={cn(
          "relative z-10 mx-auto grid max-w-6xl gap-4 px-4 pb-12 sm:px-6 md:grid-cols-3 md:gap-5",
          overlap ? "-mt-20" : "pt-12",
          className
        )}
      >
        {items.map(({ title, description, icon: Icon, featured }) => (
          <li key={title}>
            <Card
              className={cn(
                "relative h-full rounded-lg shadow-lg ring-0 [--card-spacing:--spacing(6)]",
                featured
                  ? "bg-primary text-primary-foreground"
                  : "bg-charcoal text-charcoal-foreground"
              )}
            >
              {featured ? (
                <span
                  aria-hidden
                  className="absolute -top-6 -right-6 size-14 rounded-full bg-white/15"
                />
              ) : null}
              <CardContent className="flex items-start gap-4">
                <span
                  aria-hidden
                  className={cn(
                    "grid size-14 shrink-0 place-items-center bg-white/90",
                    HEXAGON
                  )}
                >
                  <span
                    className={cn(
                      "grid size-12 place-items-center bg-white text-primary",
                      HEXAGON
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                </span>
                <div>
                  <h3 className="text-lg font-semibold">{title}</h3>
                  <p className="mt-1.5 opacity-85">{description}</p>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  )
}
