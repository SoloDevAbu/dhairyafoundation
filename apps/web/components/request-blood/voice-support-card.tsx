import { IconBrandWhatsapp, IconPhone } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

import { SITE, SOCIAL_LINKS } from "@/lib/site-content"

const whatsapp = SOCIAL_LINKS.find((link) => link.label === "WhatsApp")

export function VoiceSupportCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl font-bold">Need Immediate Voice Support?</h2>
        </CardTitle>
        <CardDescription>
          For ICU or trauma emergencies, call our 24/7 coordination desk
          directly.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Button asChild size="lg" className="h-12 w-full text-base">
          <a href={`tel:${SITE.helpline.replaceAll("-", "")}`}>
            <IconPhone aria-hidden />
            Call NGO Emergency Helpline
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
      </CardContent>
      <CardFooter className="flex-col items-start gap-0.5 bg-transparent">
        <p className="text-xs text-muted-foreground">24/7 Helpline Number</p>
        <a
          href={`tel:${SITE.helpline.replaceAll("-", "")}`}
          className="font-mono text-lg font-semibold hover:text-primary"
        >
          {SITE.helpline}
        </a>
      </CardFooter>
    </Card>
  )
}
