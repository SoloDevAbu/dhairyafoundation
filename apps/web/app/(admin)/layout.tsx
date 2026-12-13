import type { Metadata } from "next"

import { SidebarInset, SidebarProvider } from "@workspace/ui/components/sidebar"
import { Toaster } from "@workspace/ui/components/sonner"
import { TooltipProvider } from "@workspace/ui/components/tooltip"

import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { AdminTopbar } from "@/components/admin/admin-topbar"

export const metadata: Metadata = {
  title: {
    default: "Admin",
    template: "%s | Dhairya Admin",
  },
  // Internal operations console: never index.
  robots: { index: false, follow: false },
}

// TODO(auth): gate this layout to admin roles once Supabase auth is wired.
export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <TooltipProvider>
      <SidebarProvider className="print:[&_[data-slot=sidebar-container]]:hidden print:[&_[data-slot=sidebar-gap]]:hidden">
        <AdminSidebar />
        <SidebarInset className="min-w-0 bg-background">
          <AdminTopbar />
          {children}
        </SidebarInset>
      </SidebarProvider>
      <Toaster position="top-right" />
    </TooltipProvider>
  )
}
