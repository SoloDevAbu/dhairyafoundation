import Link from "next/link"
import { IconArrowRight, IconPhone } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"

import { AID_POINTS, SITE } from "@/lib/site-content"

export function MedicalAidSection() {
  return (
    <section
      id="medical-help"
      aria-labelledby="medical-aid-title"
      className="scroll-mt-28 border-t bg-blush"
    >
      <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:pt-20">
        <Card className="rounded-2xl [--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
          <CardContent className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-primary">
                Medical Emergency Aid
              </p>
              <h2
                id="medical-aid-title"
                className="mt-2 text-xl font-bold tracking-tight text-balance sm:text-2xl"
              >
                Need urgent money for hospital treatment? We are here to help
              </h2>
              <p className="mt-3 text-sm text-muted-foreground">
                Financial support for critical surgeries and ICU care after
                quick verification—paid directly to the hospital.
              </p>
              <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
                {AID_POINTS.map(({ label, icon: Icon }) => (
                  <li
                    key={label}
                    className="flex items-center gap-2 text-xs font-medium"
                  >
                    <Icon className="size-4 text-primary" aria-hidden />
                    {label}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
              <Button asChild variant="outline" size="lg" className="h-11 px-5">
                <a href={`tel:${SITE.helpline.replaceAll("-", "")}`}>
                  <IconPhone aria-hidden />
                  Call Our Helpline
                </a>
              </Button>
              <Button asChild size="lg" className="h-11 px-5">
                <Link href="/medical-help#apply">
                  Apply for Medical Aid
                  <IconArrowRight aria-hidden />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
