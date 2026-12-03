import { IconBrandWhatsapp, IconHeadset, IconPhone } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Separator } from "@workspace/ui/components/separator"

import { SITE, SOCIAL_LINKS } from "@/lib/site-content"

const whatsapp = SOCIAL_LINKS.find((link) => link.label === "WhatsApp")
const helplineHref = `tel:${SITE.helpline.replaceAll("-", "")}`

/**
 * Emergency call card. Buttons sit side by side when the card is wide
 * (tablet, above the form) and stack when it is narrow (phone, sidebar).
 */
export function VoiceSupportCard() {
  return (
    <Card className="@container relative overflow-hidden bg-charcoal text-charcoal-foreground ring-0 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <span
        aria-hidden
        className="absolute -top-10 -right-10 size-32 rounded-full bg-primary/25"
      />
      <CardHeader className="relative">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"
          >
            <IconHeadset className="size-6" />
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-success" />
            </span>
            Live 24/7
          </span>
        </div>
        <CardTitle className="mt-3">
          <h2 className="text-xl font-bold text-balance">
            Need Immediate Voice Support?
          </h2>
        </CardTitle>
        <CardDescription className="text-charcoal-foreground/75">
          For ICU or trauma emergencies, call our 24/7 coordination desk
          directly.
        </CardDescription>
      </CardHeader>

      <CardContent className="relative grid gap-4">
        <div className="grid gap-3 @md:grid-cols-2">
          <Button asChild size="lg" className="h-12 w-full text-base">
            <a href={helplineHref}>
              <IconPhone aria-hidden />
              Call Emergency Helpline
            </a>
          </Button>
          <Button
            asChild
            size="lg"
            className="h-12 w-full bg-success text-base text-white hover:bg-success/90"
          >
            <a
              href={whatsapp?.href ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
            >
              <IconBrandWhatsapp aria-hidden />
              WhatsApp Us
            </a>
          </Button>
        </div>

        <Separator className="bg-white/15" />

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-xs text-charcoal-foreground/70">
            24/7 Helpline Number
          </p>
          <a
            href={helplineHref}
            className="font-mono text-xl font-semibold tracking-tight hover:text-primary-container"
          >
            {SITE.helpline}
          </a>
        </div>
      </CardContent>
    </Card>
  )
}
