import type { Metadata } from "next"

import { AccountDetailsProvider } from "@/components/account/editable-details-card"
import { AdminDetailsCard } from "@/components/admin/profile/admin-details-card"
import { AdminPreferencesCard } from "@/components/admin/profile/admin-preferences-card"
import { AdminProfileHero } from "@/components/admin/profile/admin-profile-hero"
import { AdminSecurityCard } from "@/components/admin/profile/admin-security-card"
import { ADMIN_USER } from "@/lib/admin-dashboard-content"

export const metadata: Metadata = {
  title: "My Profile",
  description: "Your admin account details, notifications and security.",
}

export default function AdminProfilePage() {
  // TODO(auth): read the signed-in admin's profile from Supabase.
  const initialValues = {
    full_name: ADMIN_USER.name,
    email: ADMIN_USER.email,
    phone: ADMIN_USER.phone,
    role: ADMIN_USER.role,
    desk: ADMIN_USER.desk,
    photo: "",
  }

  return (
    <main className="@container/page mx-auto grid w-full max-w-6xl grid-cols-1 content-start gap-4 p-4 sm:gap-6 sm:p-6 lg:p-8">
      <AccountDetailsProvider initialValues={initialValues}>
        <AdminProfileHero />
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
            <AdminSecurityCard />
          </aside>
        </div>
      </AccountDetailsProvider>
    </main>
  )
}
