import { IconShieldCheck } from "@tabler/icons-react"

import type { CaseStudy } from "@/lib/admin-medical-aid-finance-content"

import { DashboardCard } from "../dashboard-card"
import { TonePill } from "../tone-pill"

export function CaseStudiesCard({ studies }: { studies: CaseStudy[] }) {
  return (
    <DashboardCard
      title="Anonymized Case Studies (Safe for Public Sharing)"
      action={
        <TonePill tone="success" size="sm" className="gap-1">
          <IconShieldCheck className="size-3.5" aria-hidden />
          No personal patient details
        </TonePill>
      }
    >
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {studies.map((s) => (
          <li
            key={s.code}
            className="grid content-start gap-2 rounded-xl bg-secondary/70 p-4 ring-1 ring-primary/10"
          >
            <p className="font-mono text-xs font-semibold text-primary uppercase">
              Case #{s.code} · {s.category}
            </p>
            <p className="text-sm font-medium">
              {s.who} · {s.place}
            </p>
            <p className="text-sm text-muted-foreground">{s.outcome}</p>
          </li>
        ))}
      </ul>
    </DashboardCard>
  )
}
