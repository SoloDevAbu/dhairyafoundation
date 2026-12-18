import type { AidCase } from "@/lib/admin/aid-meta"

import { DashboardCard } from "../dashboard-card"
import { formatValue } from "../format"

/** Read-only case details as submitted by the applicant. */
export function CaseDetails({ aidCase: c }: { aidCase: AidCase }) {
  const groups: { title: string; rows: [string, string | null][] }[] = [
    {
      title: "Patient",
      rows: [
        ["Name", c.patient],
        ["Age / gender", c.ageGender],
        ["Diagnosis / treatment", c.treatment],
        ["Admission", c.admission],
      ],
    },
    {
      title: "Hospital",
      rows: [
        ["Hospital", c.hospitalFull],
        ["Treating doctor", c.doctor],
        ["Estimated cost", formatValue(c.hospitalEstimate, "inr")],
        ["Aid requested", formatValue(c.amountRequested, "inr")],
      ],
    },
    {
      title: "Applicant",
      rows: [
        ["Name", `${c.applicant} (${c.relation})`],
        ["Phone", c.primaryPhone],
        ["Alternate phone", c.altPhone],
        ["Email", c.email],
        ["Address", `${c.address}, ${c.applicantCity}`],
      ],
    },
    {
      title: "Family finances",
      rows: [
        ["Monthly income", formatValue(c.monthlyIncome, "inr")],
        ["Family members", String(c.familyMembers)],
        ["Other support", c.otherSupport],
      ],
    },
  ]

  return (
    <DashboardCard
      title="Case Details"
      description="As submitted by the applicant."
    >
      <div className="grid gap-6 sm:grid-cols-2">
        {groups.map((g) => (
          <section key={g.title} className="grid content-start gap-2">
            <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {g.title}
            </h4>
            <dl className="grid gap-2 text-sm">
              {g.rows
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label} className="grid gap-0.5">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="font-medium break-words">{value}</dd>
                  </div>
                ))}
            </dl>
          </section>
        ))}
      </div>
    </DashboardCard>
  )
}
