import type { Metadata } from "next"
import Link from "next/link"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"

import { ActivityFeed } from "@/components/admin/activity-feed"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { CityFunnelTable } from "@/components/admin/ambulance/city-funnel-table"
import { FollowUpList } from "@/components/admin/ambulance/follow-up-list"
import { CriticalAidList } from "@/components/admin/critical-aid-list"
import { DashboardCard } from "@/components/admin/dashboard-card"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import { StatusCountList } from "@/components/admin/status-count-list"
import { UrgentBloodRequestList } from "@/components/admin/urgent-blood-request-list"
import { getFollowUps } from "@/lib/admin/ambulance-ops"
import { listUrgentOpenRequests } from "@/lib/admin/blood"
import {
  getAidOverview,
  getAmbulanceFunnel,
  getOperationsKpis,
  listRecentActivity,
} from "@/lib/admin/dashboard"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Operations Dashboard",
  description:
    "Overview of ambulance bookings, blood requests, donations and medical aid.",
}

export default async function AdminDashboardPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  const [kpis, aid, urgentRequests, activity, followUps, funnel] =
    await Promise.all([
      getOperationsKpis(),
      getAidOverview(),
      listUrgentOpenRequests(),
      listRecentActivity(),
      getFollowUps(),
      getAmbulanceFunnel(),
    ])

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-10 p-4 sm:p-6 lg:p-8">
      <section aria-labelledby="ops-heading" className="grid gap-5">
        <SectionHeader
          as="page"
          id="ops-heading"
          title="Operations Dashboard"
          description="Ambulance, blood and donations from the 1st of this month until now"
        />
        {kpis ? (
          <KpiGrid label="Operations key metrics" items={kpis} />
        ) : (
          <AdminLoadError />
        )}
        <DashboardCard
          title="Ambulance Requests to Follow Up"
          className="h-auto"
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/requests?tab=no_drivers_available">
                View All
              </Link>
            </Button>
          }
        >
          {followUps ? <FollowUpList {...followUps} /> : <AdminLoadError />}
        </DashboardCard>
        {funnel ? (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <DashboardCard
              title="Ambulance Requests by City"
              description="From the 1st of this month until now"
              className="h-auto"
            >
              <CityFunnelTable items={funnel.cities} />
            </DashboardCard>
            <DashboardCard
              title="Ambulance Notifications"
              description="Alerts not delivered yet, all dates"
              className="h-auto"
            >
              <StatusCountList items={funnel.delivery} />
            </DashboardCard>
          </div>
        ) : (
          <AdminLoadError />
        )}
        <div className="grid gap-5 lg:grid-cols-2">
          <DashboardCard
            title="Urgent Blood Requests"
            action={
              <Badge variant="destructive">{urgentRequests.length} open</Badge>
            }
          >
            <UrgentBloodRequestList items={urgentRequests} />
          </DashboardCard>
          <DashboardCard
            title="Recent Activity"
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/audit-logs">View All</Link>
              </Button>
            }
          >
            <ActivityFeed items={activity} />
          </DashboardCard>
        </div>
      </section>

      <section aria-labelledby="aid-heading" className="grid gap-5">
        <SectionHeader
          id="aid-heading"
          title="Medical Emergency Aid"
          description="Applications waiting at each step"
          className="border-t pt-6"
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/aid-applications">View All Applications</Link>
            </Button>
          }
        />
        {aid ? (
          <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
            <DashboardCard title="Applications by Status">
              <StatusCountList items={aid.statuses} />
            </DashboardCard>
            <DashboardCard title="Urgent Applications">
              <CriticalAidList items={aid.urgent} />
            </DashboardCard>
          </div>
        ) : (
          <p className="rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
            Medical aid is not available on this server yet.
          </p>
        )}
      </section>
    </main>
  )
}
