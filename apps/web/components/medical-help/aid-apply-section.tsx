import { SectionHeading } from "@/components/home/section-heading"

import { AidApplicationForm } from "./aid-application-form"

export function AidApplySection() {
  return (
    <section
      id="apply"
      aria-labelledby="aid-apply-title"
      className="scroll-mt-28 border-t bg-blush"
    >
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="aid-apply-title"
          title="Apply for Medical Aid"
          description="Complete all 6 steps below. Your details remain strictly confidential."
        />
        <div className="mt-8">
          <AidApplicationForm />
        </div>
      </div>
    </section>
  )
}
