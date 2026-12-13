import { CampCard } from "@/components/home/camp-card"
import { SectionHeading } from "@/components/home/section-heading"
import { CAMP_REGISTER_HREF, CAMPS } from "@/lib/camps-content"

export function UpcomingCampsSection() {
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

        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {CAMPS.map((camp) => (
            <li key={camp.name}>
              <CampCard camp={camp} registerHref={CAMP_REGISTER_HREF} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
