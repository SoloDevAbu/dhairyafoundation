import { IconPhone } from "@tabler/icons-react"

import { Card, CardContent } from "@workspace/ui/components/card"
import { Separator } from "@workspace/ui/components/separator"

import { TRUST_POINTS } from "@/lib/donate-content"
import { SITE } from "@/lib/site-content"

export function DonateSidebar() {
  return (
    <aside aria-label="Why donate with us" className="lg:sticky lg:top-32">
      <Card className="[--card-spacing:--spacing(6)]">
        <CardContent className="grid gap-5">
          <ul className="grid gap-4" aria-label="Why donate with us">
            {TRUST_POINTS.map(({ title, description, icon: Icon }) => (
              <li key={title} className="flex items-start gap-3">
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-container text-primary"
                >
                  <Icon className="size-4.5" />
                </span>
                <span className="text-sm">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-muted-foreground">
                    {description}
                  </span>
                </span>
              </li>
            ))}
          </ul>

          <Separator />

          <p className="text-sm text-muted-foreground">
            Giving by cheque, bank transfer or for a company?{" "}
            <a
              href={SITE.helplineHref}
              className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-primary hover:underline"
            >
              <IconPhone className="size-3.5" aria-hidden />
              Call {SITE.helpline}
            </a>
          </p>
        </CardContent>
      </Card>
    </aside>
  )
}
