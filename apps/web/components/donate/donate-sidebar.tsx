import { IconPhone } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Separator } from "@workspace/ui/components/separator"

import { IMPACT_POINTS, TRUST_POINTS } from "@/lib/donate-content"
import { SITE } from "@/lib/site-content"

export function DonateSidebar() {
  return (
    <aside
      aria-label="Your impact and why donate with us"
      className="grid gap-6 lg:sticky lg:top-32"
    >
      <Card className="bg-charcoal text-charcoal-foreground ring-0 [--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">
            <h2>What your gift does</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-4">
            {IMPACT_POINTS.map(({ value, label }) => (
              <li key={value} className="flex items-baseline gap-3">
                <span className="w-20 shrink-0 text-xl font-bold text-primary-container">
                  {value}
                </span>
                <span className="text-sm opacity-85">{label}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card className="[--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">
            <h2>Why donate with us</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-4">
            {TRUST_POINTS.map(({ title, description, icon: Icon }) => (
              <li key={title} className="flex items-start gap-3">
                <span
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-container text-primary"
                >
                  <Icon className="size-5" />
                </span>
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-sm text-muted-foreground">
                    {description}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <Separator className="my-5" />
          <p className="text-sm text-muted-foreground">
            Prefer to give by cheque or bank transfer, or giving on behalf of a
            company?
          </p>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="mt-3 h-11 w-full"
          >
            <a href={`tel:${SITE.helpline.replaceAll("-", "")}`}>
              <IconPhone aria-hidden />
              Call {SITE.helpline}
            </a>
          </Button>
        </CardContent>
      </Card>
    </aside>
  )
}
