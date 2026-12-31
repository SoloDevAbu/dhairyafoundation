import { NoCampsNotice } from "@/components/camps/no-camps-notice"
import { CampCard } from "@/components/home/camp-card"
import { SectionHeading } from "@/components/home/section-heading"
import type { Camp } from "@/lib/camps"

export function UpcomingCampsSection({
  camps,
  hasFeatured,
}: {
  camps: Camp[]
  /** A featured camp is already shown above this list. */
  hasFeatured: boolean
}) {
  return (
    <section
      id="upcoming-camps"
      aria-labelledby="upcoming-camps-title"
      className="scroll-mt-28 bg-background"
    >
      <div className="mx-auto max-w-7xl px-4 pt-14 pb-12 sm:px-6 lg:pt-20 lg:pb-16">
        <SectionHeading
          id="upcoming-camps-title"
          eyebrow="Upcoming Camps"
          title="Join a Blood Donation Camp Near You"
          description="Pick a verified camp, reserve a slot and walk in at your time. Every camp is run with a licensed partner blood bank."
          align="center"
        />

        {camps.length > 0 ? (
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
            {camps.map((camp) => (
              <li key={camp.id}>
                <CampCard camp={camp} />
              </li>
            ))}
          </ul>
        ) : (
          <NoCampsNotice more={hasFeatured} className="mt-10" />
        )}
      </div>
    </section>
  )
}
