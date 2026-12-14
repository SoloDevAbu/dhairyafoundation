import type { Metadata } from "next"

import { AccountDetailsProvider } from "@/components/account/editable-details-card"
import { AdminDetailsCard } from "@/components/admin/profile/admin-details-card"
import { AdminPreferencesCard } from "@/components/admin/profile/admin-preferences-card"
import { AdminProfileHero } from "@/components/admin/profile/admin-profile-hero"
import { AdminSecurityCard } from "@/components/admin/profile/admin-security-card"
import type { AdminIdentity } from "@/lib/auth/admin-identity"
import { requireAdmin } from "@/lib/auth/require-admin"
import { resolveAvatarUrl } from "@/lib/profile/avatar"
import { nationalPhone } from "@/lib/profile-content"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = {
  title: "My Profile",
  description: "Your admin account details, notifications and security.",
}

const formatSignIn = (iso: string | undefined) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      })
    : null

export default async function AdminProfilePage() {
  // The (admin) layout already checked this; the result is cached per request.
  const check = await requireAdmin()
  if (!check.ok) return null
  const { profile } = check.context

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const photo = await resolveAvatarUrl(profile.avatar_url)

  const admin: AdminIdentity = {
    id: profile.id,
    name: profile.full_name || profile.email || "Admin",
    email: profile.email ?? "",
    phone: nationalPhone(profile.phone),
    avatarUrl: photo,
    memberSince: profile.created_at.slice(0, 10),
    roleLabel: "Admin",
  }

  const initialValues = {
    full_name: profile.full_name,
    email: admin.email,
    phone: admin.phone,
    role: admin.roleLabel,
    photo: photo ?? "",
  }

  return (
    <main className="@container/page mx-auto grid w-full max-w-6xl grid-cols-1 content-start gap-4 p-4 sm:gap-6 sm:p-6 lg:p-8">
      <AccountDetailsProvider initialValues={initialValues}>
        <AdminProfileHero admin={admin} />
        {/* Sized to the content area (it shrinks when the sidebar opens): one
            column, then two settings cards side by side, then a settings
            column beside the details. */}
        <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 @5xl/page:grid-cols-[minmax(0,1fr)_22rem]">
          <AdminDetailsCard />
          <aside
            aria-label="Account settings"
            className="grid grid-cols-1 items-start gap-4 sm:gap-6 @2xl/page:grid-cols-2 @5xl/page:sticky @5xl/page:top-22 @5xl/page:grid-cols-1"
          >
            <AdminPreferencesCard />
            <AdminSecurityCard
              lastSignIn={formatSignIn(user?.last_sign_in_at)}
            />
          </aside>
        </div>
      </AccountDetailsProvider>
    </main>
  )
}
