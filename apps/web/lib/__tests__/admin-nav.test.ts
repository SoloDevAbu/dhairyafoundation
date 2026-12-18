import { describe, expect, it } from "vitest"

import { adminBreadcrumbs } from "../admin-nav"

describe("adminBreadcrumbs", () => {
  it("shows only Dashboard on the dashboard", () => {
    expect(adminBreadcrumbs("/admin")).toEqual([
      { label: "Dashboard", href: "/admin" },
    ])
  })

  it("adds the sidebar group as plain text and the page as a link", () => {
    expect(adminBreadcrumbs("/admin/users")).toEqual([
      { label: "Dashboard", href: "/admin" },
      { label: "Ambulance App" },
      { label: "Users", href: "/admin/users" },
    ])
  })

  it("adds a detail id after the list page", () => {
    expect(adminBreadcrumbs("/admin/blood-requests/BR-1023")).toEqual([
      { label: "Dashboard", href: "/admin" },
      { label: "Blood Management" },
      { label: "Blood Requests", href: "/admin/blood-requests" },
      { label: "BR-1023" },
    ])
  })

  it("says Details instead of a UUID", () => {
    expect(
      adminBreadcrumbs("/admin/users/db2094b1-c43e-48be-874b-1be3f26c5b9c")
    ).toEqual([
      { label: "Dashboard", href: "/admin" },
      { label: "Ambulance App" },
      { label: "Users", href: "/admin/users" },
      { label: "Details" },
    ])
  })

  it("handles top-level and extra pages", () => {
    expect(adminBreadcrumbs("/admin/volunteers").at(-1)).toEqual({
      label: "Volunteers",
      href: "/admin/volunteers",
    })
    expect(adminBreadcrumbs("/admin/profile").at(-1)).toEqual({
      label: "My Profile",
      href: "/admin/profile",
    })
  })

  it("does not confuse /admin/riders with /admin/rider-approvals", () => {
    expect(adminBreadcrumbs("/admin/rider-approvals").at(-1)?.label).toBe(
      "Rider Approvals"
    )
  })

  it("nests CSR pages and their detail ids", () => {
    expect(adminBreadcrumbs("/admin/csr/requests/CSR-1041")).toEqual([
      { label: "Dashboard", href: "/admin" },
      { label: "CSR Partnerships" },
      { label: "Company Requests", href: "/admin/csr/requests" },
      { label: "CSR-1041" },
    ])
  })
})
