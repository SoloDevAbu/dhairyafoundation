import { DONOR_MATCH_STEPS } from "@/lib/site-content"

import { SectionHeading } from "./section-heading"
import { StepCard } from "./step-card"

export function DonorMatchSection() {
  return (
    <section
      id="request-blood"
      aria-labelledby="donor-match-title"
      className="scroll-mt-28 bg-blush"
    >
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="donor-match-title"
          title="How we find a donor for you"
          description="Every blood request is verified by our coordination desk and matched with voluntary donors in your city."
          action={{ label: "Submit a Blood Request", href: "/request-blood" }}
        />
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
          {DONOR_MATCH_STEPS.map((step, i) => (
            <li key={step.title}>
              <StepCard
                {...step}
                stepLabel={`Step ${i + 1}`}
                highlightStep={i === DONOR_MATCH_STEPS.length - 1}
              />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
