import {
  IconAmbulance,
  IconBriefcase,
  IconChartBar,
  IconCreditCard,
  IconDroplet,
  IconFirstAidKit,
  IconHeadset,
  IconHeartHandshake,
  IconHistory,
  IconLayoutDashboard,
  IconMail,
  IconSettings,
  IconShieldLock,
  IconWorldWww,
  type Icon,
} from "@tabler/icons-react"

/** Admin console navigation, shared by the sidebar and the breadcrumbs. */

/** Live sidebar counts, loaded by the admin layout. */
export type AdminBadges = {
  /** Pending rider applications. */
  riderApprovals?: number | null
  /** Donors waiting for verification. */
  donorApplications?: number | null
  /** Open blood requests. */
  bloodRequests?: number | null
  /** Open contact enquiries. */
  enquiries?: number | null
  /** Flagged fare disputes. */
  fareDisputes?: number | null
  /** Open complaints. */
  complaints?: number | null
  /** New medical aid applications. */
  aidApplications?: number | null
  /** Aid cases waiting for verification. */
  aidVerification?: number | null
  /** Aid cases waiting for the committee. */
  aidCommittee?: number | null
}

export type AdminNavSubItem = {
  label: string
  /** Omit while the route is not built yet: rendered as a non-navigable item. */
  href?: string
  /** Fixed sample count (mock pages). */
  badge?: number
  /** Live count passed in from the server layout. */
  badgeKey?: keyof AdminBadges
}

export type AdminNavItem = {
  label: string
  icon: Icon
  href?: string
  /** Live count passed in from the server layout. */
  badgeKey?: keyof AdminBadges
  children?: AdminNavSubItem[]
  defaultOpen?: boolean
}

// TODO(admin): add hrefs as each admin route ships.
export const ADMIN_NAV: AdminNavItem[] = [
  { label: "Dashboard", icon: IconLayoutDashboard, href: "/admin" },
  {
    label: "Medical Aid",
    icon: IconFirstAidKit,
    defaultOpen: true,
    children: [
      {
        label: "Aid Applications",
        href: "/admin/aid-applications",
        badgeKey: "aidApplications",
      },
      {
        label: "Verification Queue",
        href: "/admin/aid-verification",
        badgeKey: "aidVerification",
      },
      {
        label: "Committee Approvals",
        href: "/admin/aid-committee",
        badgeKey: "aidCommittee",
      },
      { label: "Disbursements", href: "/admin/disbursements" },
      { label: "Hospital Directory", href: "/admin/hospital-directory" },
      { label: "Aid Reports", href: "/admin/aid-reports" },
    ],
  },
  {
    label: "Blood Management",
    icon: IconDroplet,
    defaultOpen: true,
    children: [
      {
        label: "Donor Applications",
        href: "/admin/donor-applications",
        badgeKey: "donorApplications",
      },
      { label: "Donors List", href: "/admin/donors" },
      {
        label: "Blood Requests",
        href: "/admin/blood-requests",
        badgeKey: "bloodRequests",
      },
      { label: "Donor Matching & Outreach", href: "/admin/donor-matching" },
      { label: "Camps & Events", href: "/admin/camps" },
    ],
  },
  {
    label: "Ambulance App",
    icon: IconAmbulance,
    defaultOpen: true,
    children: [
      { label: "Requests", href: "/admin/requests" },
      { label: "Bookings", href: "/admin/bookings" },
      { label: "Users", href: "/admin/users" },
      { label: "Riders (Drivers)", href: "/admin/riders" },
      {
        label: "Rider Approvals",
        href: "/admin/rider-approvals",
        badgeKey: "riderApprovals",
      },
      {
        label: "Fare Disputes",
        href: "/admin/fare-disputes",
        badgeKey: "fareDisputes",
      },
      {
        label: "Complaints",
        href: "/admin/complaints",
        badgeKey: "complaints",
      },
      { label: "Service Cities", href: "/admin/service-cities" },
      { label: "Facilities", href: "/admin/facilities" },
    ],
  },
  { label: "Volunteers", icon: IconHeartHandshake, href: "/admin/volunteers" },
  {
    label: "Enquiries",
    icon: IconMail,
    href: "/admin/enquiries",
    badgeKey: "enquiries",
  },
  // CSR projects, events and annual reports are hidden: not needed for now.
  {
    label: "CSR Requests",
    icon: IconBriefcase,
    href: "/admin/csr/requests",
  },
  {
    label: "Finance",
    icon: IconCreditCard,
    children: [{ label: "Donations", href: "/admin/donations" }],
  },
  {
    label: "Website CMS",
    icon: IconWorldWww,
    children: [
      { label: "Pages" },
      { label: "Camps & Gallery" },
      { label: "Testimonials" },
      { label: "Team" },
    ],
  },
]

export const ADMIN_SYSTEM_NAV: AdminNavItem[] = [
  { label: "Reports & Analytics", icon: IconChartBar },
  { label: "Support Tickets", icon: IconHeadset },
  { label: "Roles & Permissions", icon: IconShieldLock },
  { label: "Activity Logs", icon: IconHistory, href: "/admin/audit-logs" },
  { label: "Settings", icon: IconSettings, href: "/admin/settings" },
]

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type AdminCrumb = { label: string; href?: string }

/** Pages that are not in the sidebar but still need a breadcrumb label. */
const EXTRA_PAGES: Record<string, string> = {
  "/admin/profile": "My Profile",
}

/**
 * Breadcrumb trail for an admin path, built from the sidebar: Dashboard, then
 * the sidebar group (plain text), the page, and a detail id if there is one.
 * `/admin` itself returns just "Dashboard".
 */
export function adminBreadcrumbs(pathname: string): AdminCrumb[] {
  const path = pathname.replace(/\/+$/, "") || "/admin"
  const trail: AdminCrumb[] = [{ label: "Dashboard", href: "/admin" }]
  if (path === "/admin") return trail

  const matches = (href?: string) =>
    !!href &&
    href !== "/admin" &&
    (path === href || path.startsWith(`${href}/`))

  let pageHref: string | undefined
  for (const item of [...ADMIN_NAV, ...ADMIN_SYSTEM_NAV]) {
    if (matches(item.href)) {
      trail.push({ label: item.label, href: item.href })
      pageHref = item.href
      break
    }
    const child = item.children?.find((c) => matches(c.href))
    if (child) {
      trail.push({ label: item.label })
      trail.push({ label: child.label, href: child.href })
      pageHref = child.href
      break
    }
  }

  if (!pageHref) {
    const extra = Object.keys(EXTRA_PAGES).find((href) => matches(href))
    if (!extra) return trail
    trail.push({ label: EXTRA_PAGES[extra]!, href: extra })
    pageHref = extra
  }

  const rest = path.slice(pageHref.length).split("/").filter(Boolean)
  if (rest.length > 0) {
    const id = decodeURIComponent(rest[rest.length - 1]!)
    // Long database ids (UUIDs) mean nothing to people: say "Details".
    trail.push({ label: UUID_RE.test(id) ? "Details" : id })
  }
  return trail
}
