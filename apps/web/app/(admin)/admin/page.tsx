import type { Metadata } from "next"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { ActivityFeed } from "@/components/admin/activity-feed"
import { BreakdownBars } from "@/components/admin/breakdown-bars"
import { HighlightBarChart, TrendLineChart } from "@/components/admin/charts"
import { CriticalAidList } from "@/components/admin/critical-aid-list"
import { DashboardCard } from "@/components/admin/dashboard-card"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import { StatusCountList } from "@/components/admin/status-count-list"
import { UrgentBloodRequestList } from "@/components/admin/urgent-blood-request-list"
import {
  AID_BY_DISEASE,
  AID_BY_STATUS,
  AID_DISBURSED_BY_MONTH,
  BOOKINGS_PER_DAY,
  CRITICAL_AID_APPLICATIONS,
  DONATIONS_7_DAYS,
  MEDICAL_AID_KPIS,
  NEW_REGISTRATIONS,
  OPERATIONS_KPIS,
  RECENT_ACTIVITY,
  REQUESTS_BY_BLOOD_GROUP,
  REQUESTS_BY_CITY,
} from "@/lib/admin-dashboard-content"
import { listUrgentOpenRequests } from "@/lib/admin/blood"

export const metadata: Metadata = {
  title: "Operations Dashboard",
  description:
    "Real-time overview across blood donation and emergency ambulance dispatch.",
}

const sum = (xs: { value: number }[]) => xs.reduce((t, x) => t + x.value, 0)

/** Small two-line mono figure shown top-right of a chart card. */
function ChartFigure({
  value,
  caption,
  className,
}: {
  value: string
  caption: string
  className?: string
}) {
  return (
    <p
      className={cn(
        "text-right font-mono text-xs leading-tight font-semibold",
        className
      )}
    >
      {value}
      <br />
      <span className="font-medium">{caption}</span>
    </p>
  )
}

const CRITICAL_BADGE = "ring-1 ring-destructive/20"

export default async function AdminDashboardPage() {
  const urgentRequests = await listUrgentOpenRequests()
  const donationsLakh = (sum(DONATIONS_7_DAYS) / 100_000).toFixed(2)
  const bookingsToday = BOOKINGS_PER_DAY.at(-1)?.value ?? 0
  const aidThisMonth = AID_DISBURSED_BY_MONTH.at(-1)?.value ?? 0

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-10 p-4 sm:p-6 lg:p-8">
      {/* ── Operations ─────────────────────────────── */}
      <section aria-labelledby="ops-heading" className="grid gap-5">
        <SectionHeader
          as="page"
          id="ops-heading"
          title="Operations Dashboard"
          description="Real-time overview across Blood Donation & Emergency Ambulance Dispatch"
          action={
            <Badge className="h-6 gap-1.5 bg-success/10 px-2.5 text-success">
              <span
                className="size-1.5 animate-pulse rounded-full bg-success"
                aria-hidden
              />
              24/7 Desk Live
            </Badge>
          }
        />

        <KpiGrid label="Operations key metrics" items={OPERATIONS_KPIS} />

        <div className="grid gap-5 lg:grid-cols-2">
          <DashboardCard
            title="Donations Over Time (7 Days)"
            action={
              <ChartFigure
                value={`₹${donationsLakh}L`}
                caption="Total"
                className="text-primary"
              />
            }
          >
            <TrendLineChart
              data={DONATIONS_7_DAYS}
              seriesLabel="Donations"
              format="inr"
            />
          </DashboardCard>
          <DashboardCard
            title="Ambulance Bookings Per Day"
            action={
              <span className="font-mono text-xs font-semibold text-tertiary dark:text-tertiary-container">
                {bookingsToday} Today
              </span>
            }
          >
            <HighlightBarChart data={BOOKINGS_PER_DAY} seriesLabel="Bookings" />
          </DashboardCard>

          <DashboardCard title="Requests by Blood Group (This Month)">
            <BreakdownBars
              items={REQUESTS_BY_BLOOD_GROUP}
              columns={2}
              labelWidth="2.25rem"
              monoLabels
            />
          </DashboardCard>
          <DashboardCard title="Requests by City (This Month)">
            <BreakdownBars items={REQUESTS_BY_CITY} labelWidth="5.5rem" />
          </DashboardCard>

          <DashboardCard
            title="New Registrations (This Week)"
            action={
              <span className="block max-w-32 text-right text-xs text-muted-foreground">
                Donors vs App Users vs Riders
              </span>
            }
          >
            <BreakdownBars items={NEW_REGISTRATIONS} layout="stacked" />
          </DashboardCard>
        </div>
      </section>

      {/* ── Medical aid ─────────────────────────────── */}
      <section aria-labelledby="aid-heading" className="grid gap-5">
        <SectionHeader
          id="aid-heading"
          title="Medical Emergency Aid Overview"
          description="Direct-to-hospital financial assistance pipeline & fund health"
          className="border-t pt-6"
          action={
            // TODO(admin): link to /admin/medical-aid once the route exists.
            <Button variant="outline" size="sm" type="button">
              View All Applications
            </Button>
          }
        />

        <KpiGrid label="Medical aid key metrics" items={MEDICAL_AID_KPIS} />

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          <DashboardCard
            title="Aid Disbursed by Month"
            action={
              <ChartFigure
                value={`₹${aidThisMonth}`}
                caption="Lakhs"
                className="text-primary"
              />
            }
          >
            <HighlightBarChart
              data={AID_DISBURSED_BY_MONTH}
              seriesLabel="Disbursed"
              format="inr-lakh"
            />
          </DashboardCard>
          <DashboardCard title="Aid by Disease / Treatment">
            <BreakdownBars
              items={AID_BY_DISEASE}
              unit="%"
              labelWidth="6.5rem"
              className="gap-y-5"
            />
          </DashboardCard>
          <DashboardCard
            title="Applications by Status"
            className="md:col-span-2 xl:col-span-1"
          >
            <StatusCountList items={AID_BY_STATUS} />
          </DashboardCard>
        </div>

        <DashboardCard
          title="Critical Medical Aid Applications"
          action={
            <Badge variant="destructive" className={CRITICAL_BADGE}>
              Immediate Review
            </Badge>
          }
        >
          <CriticalAidList items={CRITICAL_AID_APPLICATIONS} />
        </DashboardCard>

        <div className="grid gap-5 lg:grid-cols-2">
          <DashboardCard
            title="Live Urgent Blood Requests"
            action={
              <Badge variant="destructive" className={CRITICAL_BADGE}>
                {urgentRequests.length} Open
              </Badge>
            }
          >
            <UrgentBloodRequestList items={urgentRequests} />
          </DashboardCard>
          <DashboardCard title="Recent Activity Feed">
            <ActivityFeed items={RECENT_ACTIVITY} />
          </DashboardCard>
        </div>
      </section>
    </main>
  )
}
