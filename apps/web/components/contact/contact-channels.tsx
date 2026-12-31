import { Fragment } from "react"

import { Card, CardContent } from "@workspace/ui/components/card"
import { cn } from "@workspace/ui/lib/utils"

import { CONTACT_CHANNELS } from "@/lib/contact-content"

export function ContactChannels() {
  return (
    <section aria-label="Contact details" className="bg-blush">
      <ul className="mx-auto grid max-w-7xl gap-5 px-4 pt-14 sm:px-6 md:grid-cols-3 lg:pt-20">
        {CONTACT_CHANNELS.map(({ title, icon: Icon, lines }) => (
          <li key={title}>
            <Card className="h-full [--card-spacing:--spacing(8)]">
              <CardContent className="flex flex-col items-center text-center">
                <span
                  aria-hidden
                  className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-md"
                >
                  <Icon className="size-6" />
                </span>
                <h2 className="mt-5 text-base font-semibold">{title}</h2>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {lines.map((line) => (
                    <li key={line.label}>
                      {line.href ? (
                        <a
                          href={line.href}
                          {...(line.href.startsWith("http")
                            ? { target: "_blank", rel: "noopener noreferrer" }
                            : {})}
                          className={cn(
                            "[overflow-wrap:anywhere] transition-colors hover:text-primary",
                            line.mono && "font-mono"
                          )}
                        >
                          {/* A long email breaks after the @, not mid-word. */}
                          {line.label.split("@").map((part, index) => (
                            <Fragment key={part}>
                              {index > 0 ? (
                                <>
                                  @<wbr />
                                </>
                              ) : null}
                              {part}
                            </Fragment>
                          ))}
                        </a>
                      ) : (
                        line.label
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  )
}
