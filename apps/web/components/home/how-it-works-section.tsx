import { SITE, PROCESS_STEPS } from "@/lib/site-content"

import { SectionHeading } from "./section-heading"
import { StepCard } from "./step-card"

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-title"
      className="scroll-mt-28 bg-blush"
    >
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="how-it-works-title"
          title={`How ${SITE.name} Works`}
          description="A transparent, medically verified 3-step process for both voluntary donors and patient families."
        />
        <ol className="mt-8 grid gap-4 md:grid-cols-3 lg:gap-5">
          {PROCESS_STEPS.map((step) => (
            <li key={step.title}>
              <StepCard {...step} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
