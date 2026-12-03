import {
  IconCircleCheck,
  IconFileInvoice,
  IconShieldExclamation,
} from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import { StepCard } from "@/components/home/step-card"
import {
  AID_STATS,
  AID_STEPS,
  DOCUMENTS,
  ELIGIBILITY,
} from "@/lib/medical-help-content"

export function AidOverview() {
  return (
    <div className="bg-blush">
      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:pt-14">
        <Alert
          role="note"
          className="border-warning/30 bg-warning/10 px-4 py-3"
        >
          <IconShieldExclamation className="text-warning" aria-hidden />
          <AlertDescription className="font-medium text-foreground">
            Important: Aid is given after verification and is paid directly to
            the hospital. No cash is handed to individuals, and no patient
            personal details are ever shown publicly.
          </AlertDescription>
        </Alert>

        <section aria-label="Medical aid impact" className="mt-6">
          <dl className="grid gap-4 md:grid-cols-3">
            {AID_STATS.map((stat) => (
              <Card key={stat.label} className="[--card-spacing:--spacing(6)]">
                <CardContent className="flex flex-col">
                  <dd className="order-1 font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-primary">
                    {stat.value}
                  </dd>
                  <dt className="order-2 mt-1 font-semibold">{stat.label}</dt>
                  <dd className="order-3 mt-1 text-muted-foreground">
                    {stat.note}
                  </dd>
                </CardContent>
              </Card>
            ))}
          </dl>
        </section>
      </div>

      <section
        aria-labelledby="aid-steps-title"
        className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20"
      >
        <SectionHeading
          id="aid-steps-title"
          title="How Medical Aid Works"
          description="A transparent four-step process. Every rupee goes straight to the hospital."
        />
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
          {AID_STEPS.map((step, i) => (
            <li key={step.title}>
              <StepCard
                {...step}
                stepLabel={`Step ${i + 1}`}
                highlightStep={i === AID_STEPS.length - 1}
              />
            </li>
          ))}
        </ol>

        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:gap-5">
          <Card>
            <CardHeader>
              <CardTitle>
                <h3 className="text-lg font-semibold">Eligibility Criteria</h3>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {ELIGIBILITY.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <IconCircleCheck
                      className="mt-0.5 size-5 shrink-0 text-success"
                      aria-hidden
                    />
                    <span className="text-muted-foreground">{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <h3 className="text-lg font-semibold">Documents Needed</h3>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {DOCUMENTS.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <IconFileInvoice
                      className="mt-0.5 size-5 shrink-0 text-primary"
                      aria-hidden
                    />
                    <span className="text-muted-foreground">{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  )
}
