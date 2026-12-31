import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { SidebarInset, SidebarProvider } from "@workspace/ui/components/sidebar"
import { Toaster } from "@workspace/ui/components/sonner"
import { TooltipProvider } from "@workspace/ui/components/tooltip"

import { AdminIdleWatch } from "@/components/admin/admin-idle-watch"
import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { AdminTopbar } from "@/components/admin/admin-topbar"
import {
  countOpenBloodRequests,
  countOpenEnquiries,
  countUnverifiedDonors,
} from "@/lib/admin/blood"
import { countAidQueues } from "@/lib/admin/aid"
import { countOpenComplaints } from "@/lib/admin/complaints"
import { countNewCsrRequests } from "@/lib/admin/csr"
import { countFlaggedFares } from "@/lib/admin/fare-disputes"
import { countPendingApplications } from "@/lib/admin/riders"
import { countPendingVolunteers } from "@/lib/admin/volunteers"
import type { AdminBadges } from "@/lib/admin-nav"
import type { AdminIdentity } from "@/lib/auth/admin-identity"
import { requireAdmin } from "@/lib/auth/require-admin"
import { resolveAvatarUrl } from "@/lib/profile/avatar"
import { nationalPhone } from "@/lib/profile-content"

export const metadata: Metadata = {
  title: {
    default: "Admin",
    template: "%s | Dhairya Admin",
  },
  // Internal operations console: never index.
  robots: { index: false, follow: false },
}

/**
 * Server-side admin gate (`docs/decisions/004`): only an active account with
 * `profiles.role = 'admin'` gets past this layout. Admin Server Actions call
 * `requireAdmin()` again, because a layout check does not cover them.
 */
export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const check = await requireAdmin()
  if (!check.ok) {
    redirect(
      check.reason === "signed-out"
        ? "/admin/login"
        : `/admin/login?error=${check.reason}`
    )
  }

  const { profile } = check.context
  const admin: AdminIdentity = {
    id: profile.id,
    name: profile.full_name || profile.email || "Admin",
    email: profile.email ?? "",
    phone: nationalPhone(profile.phone),
    avatarUrl: await resolveAvatarUrl(profile.avatar_url),
    memberSince: profile.created_at.slice(0, 10),
    roleLabel: "Admin",
  }
  const [
    riderApprovals,
    donorApplications,
    bloodRequests,
    enquiries,
    fareDisputes,
    complaints,
    aid,
    volunteers,
    csrRequests,
  ] = await Promise.all([
    countPendingApplications(),
    countUnverifiedDonors(),
    countOpenBloodRequests(),
    countOpenEnquiries(),
    countFlaggedFares(),
    countOpenComplaints(),
    countAidQueues(),
    countPendingVolunteers(),
    countNewCsrRequests(),
  ])
  const badges: AdminBadges = {
    riderApprovals,
    donorApplications,
    bloodRequests,
    enquiries,
    fareDisputes,
    complaints,
    aidApplications: aid.applications,
    aidVerification: aid.verification,
    aidCommittee: aid.committee,
    volunteers,
    csrRequests,
  }

  return (
    <TooltipProvider>
      <SidebarProvider className="print:[&_[data-slot=sidebar-container]]:hidden print:[&_[data-slot=sidebar-gap]]:hidden">
        <AdminSidebar admin={admin} badges={badges} />
        <SidebarInset className="min-w-0 bg-background">
          <AdminTopbar admin={admin} />
          {children}
        </SidebarInset>
      </SidebarProvider>
      <AdminIdleWatch />
      <Toaster position="top-right" />
    </TooltipProvider>
  )
}
