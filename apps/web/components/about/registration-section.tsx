import { NGO_REGISTRATION } from "@workspace/shared/constants"
import { Card, CardContent } from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import { SITE } from "@/lib/site-content"

/** Official registration of the foundation, in English and Marathi. */
export function RegistrationSection() {
  return (
    <section
      id="registration"
      aria-labelledby="registration-title"
      className="border-t bg-background"
    >
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="registration-title"
          eyebrow="Registered NGO"
          title="Registration Details"
          align="center"
        />
        <Card className="mt-8">
          <CardContent>
            <dl className="divide-y [&>div]:grid [&>div]:gap-1 [&>div]:py-4 [&>div]:first:pt-0 [&>div]:last:pb-0 [&>div]:sm:grid-cols-[14rem_1fr] [&_dd]:font-medium [&_dd]:[overflow-wrap:anywhere] [&_dt]:text-muted-foreground">
              <div>
                <dt>Name</dt>
                <dd>{SITE.legalName}</dd>
              </div>
              <div>
                <dt>Registration No.</dt>
                <dd>{NGO_REGISTRATION.number}</dd>
              </div>
              <div lang="mr">
                <dt>नोंदणी क्रमांक</dt>
                <dd>{NGO_REGISTRATION.numberMarathi}</dd>
              </div>
              <div>
                <dt>Registration Date</dt>
                <dd>
                  <time dateTime={NGO_REGISTRATION.date}>
                    {NGO_REGISTRATION.dateLabel}
                  </time>
                </dd>
              </div>
              <div lang="mr">
                <dt>नोंदणी दिनांक</dt>
                <dd>
                  <time dateTime={NGO_REGISTRATION.date}>
                    {NGO_REGISTRATION.dateLabelMarathi}
                  </time>
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
