import {
  type TablerIcon,
  IconAsterisk,
  IconBolt,
  IconBrandFacebook,
  IconBrandGoogle,
  IconBrandInstagram,
  IconBrandLinkedin,
  IconBrandWhatsapp,
  IconBrandYoutube,
  IconBuildingBank,
  IconClipboardList,
  IconDroplet,
  IconFileCheck,
  IconHeartHandshake,
  IconRosetteDiscountCheck,
  IconShieldCheck,
  IconShieldPlus,
  IconSpeakerphone,
  IconUserPlus,
} from "@tabler/icons-react"

export const SITE = {
  name: "dhairyafoundation",
  legalName: "Dhairya Foundation",
  url: "https://dhairyafoundation.org",
  /** 24/7 contact and emergency number, as shown on the site. */
  helpline: "+91 88504 48915",
  /** Same number for tel: links. */
  helplineHref: "tel:+918850448915",
  /** Same number in E.164, for structured data. */
  helplineE164: "+918850448915",
  description:
    "Dhairya Foundation is an NBTC-aligned voluntary blood donor network in India. Become a donor, request verified blood units, find blood donation camps, or apply for medical emergency aid.",
}

/**
 * Official social profiles. Share-tracking parameters (?igsh=, ?si=) are left
 * off. WhatsApp is the community group invite link.
 */
export const SOCIAL_LINKS: { label: string; href: string; icon: TablerIcon }[] =
  [
    {
      label: "Instagram",
      href: "https://www.instagram.com/dhirya_social_w.foundation",
      icon: IconBrandInstagram,
    },
    {
      label: "YouTube",
      href: "https://www.youtube.com/@dhairyasocialwelfarefounda6596",
      icon: IconBrandYoutube,
    },
    {
      label: "Facebook",
      href: "https://www.facebook.com/share/1M4iSE5E6Z/",
      icon: IconBrandFacebook,
    },
    {
      label: "LinkedIn",
      href: "https://www.linkedin.com/company/dhairya-social-welfare-foundation/",
      icon: IconBrandLinkedin,
    },
    {
      label: "WhatsApp",
      href: "https://chat.whatsapp.com/KW3eHju2bHXBlTGD6FpaoV",
      icon: IconBrandWhatsapp,
    },
    {
      label: "Google",
      href: "https://share.google/UeJaPRCigUQC9I8jJ",
      icon: IconBrandGoogle,
    },
  ]

/**
 * Hero background slides. Free photos from Unsplash (Unsplash License: free for
 * commercial use, no attribution required). Credits:
 * - Lalithmalhaar Gudi — https://unsplash.com/photos/T1C9zpFpky4
 * - unsplash.com/photos/2rNHliX6XHk
 * - LuAnn Hunt — https://unsplash.com/photos/X20g2GQsVdA
 * To use your own photos, put them in apps/web/public/images/ and use "/images/<file>".
 */
export const HERO_SLIDES = [
  {
    src: "https://images.unsplash.com/photo-1615461066159-fea0960485d5",
    alt: "Healthcare worker drawing blood from a donor at a donation camp",
  },
  {
    src: "https://images.unsplash.com/photo-1619025873875-59dfdd2bbbd6",
    alt: "Ambulance rushing a patient to hospital in Hyderabad",
  },
  {
    src: "https://images.unsplash.com/photo-1536856136534-bb679c52a9aa",
    alt: "Volunteer donor giving blood at a community blood drive",
  },
]

/** Account pages. TODO(auth): connect both to Supabase Auth. */
export const LOGIN_HREF = "/login"
export const SIGNUP_HREF = "/signup"
export const FORGOT_PASSWORD_HREF = "/forgot-password"

export type NavLink = { label: string; href: string; description?: string }
export type NavGroup = { label: string; children: NavLink[] }
export type NavItem = NavLink | NavGroup

export const isNavGroup = (item: NavItem): item is NavGroup =>
  "children" in item

/** Main navigation: the most used pages stay on top, the rest are grouped. */
export const NAV_ITEMS: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "Request Blood", href: "/request-blood" },
  { label: "Ambulance", href: "/ambulance" },
  { label: "Medical Help", href: "/medical-help" },
  {
    label: "Get Involved",
    children: [
      {
        label: "Become a Donor",
        href: "/become-donor",
        description: "Register as a voluntary blood donor",
      },
      {
        label: "Become a Volunteer",
        href: "/become-volunteer",
        description: "Help at camps, events and emergencies",
      },
      {
        label: "Camps & Events",
        href: "/camps",
        description: "Upcoming blood donation drives",
      },
      {
        label: "Donor Eligibility",
        href: "/donor-eligibility",
        description: "Check if you can donate today",
      },
      {
        label: "CSR Partnership",
        href: "/csr",
        description: "Donate to our work as a company",
      },
    ],
  },
  {
    label: "About",
    children: [
      {
        label: "About Us",
        href: "/about",
        description: "Our mission, team and impact",
      },
      {
        label: "Contact",
        href: "/contact",
        description: "Reach our coordination desk",
      },
    ],
  },
]

export type Highlight = {
  title: string
  description: string
  icon: TablerIcon
  featured?: boolean
}

export const HIGHLIGHTS: Highlight[] = [
  {
    title: "Voluntary Donation",
    description:
      "Safe 20-minute blood donation at verified camps across 28 cities.",
    icon: IconDroplet,
  },
  {
    title: "24/7 Blood Dispatch",
    description:
      "Rapid donor matching and hospital coordination within 15 minutes.",
    icon: IconAsterisk,
    featured: true,
  },
  {
    title: "NAT-Tested Safety",
    description:
      "Every unit is lab-screened and stored in cold-chain blood banks.",
    icon: IconShieldPlus,
  },
]

/** Homepage impact numbers; `suffix` is shown after the animated count. */
export const STATS: {
  value: number
  suffix?: string
  label: string
  note: string
}[] = [
  {
    value: 48320,
    suffix: "+",
    label: "Total Donors",
    note: "Active across 28 cities",
  },
  { value: 124650, label: "Lives Saved", note: "Verified hospital matches" },
  { value: 62180, label: "Units Collected", note: "Screened & separated" },
  { value: 1420, label: "Camps Held", note: "Colleges, offices & RWAs" },
]

export type Step = {
  title: string
  description: string
  icon: TablerIcon
}

export const DONOR_MATCH_STEPS: Step[] = [
  {
    title: "Submit request",
    description:
      "Share patient blood group, hospital, city, area, and urgency level.",
    icon: IconClipboardList,
  },
  {
    title: "Our team verifies",
    description:
      "Coordinators confirm hospital details and call you within 15 minutes.",
    icon: IconShieldCheck,
  },
  {
    title: "We contact matching donors near you",
    description:
      "We alert eligible registered donors in your city and nearby areas.",
    icon: IconSpeakerphone,
  },
  {
    title: "Donor connects with you",
    description:
      "With mutual consent, the matched donor coordinates directly at the hospital.",
    icon: IconHeartHandshake,
  },
]

export const PROCESS_STEPS: Step[] = [
  {
    title: "1. Register",
    description:
      "Complete a quick donor eligibility form or submit an emergency blood request with hospital details.",
    icon: IconUserPlus,
  },
  {
    title: "2. Get verified",
    description:
      "Our medical coordinators verify donor health screening or confirm patient prescriptions within 15 minutes.",
    icon: IconFileCheck,
  },
  {
    title: "3. Donate / Request",
    description:
      "Visit a nearby camp or receive matched units directly from a licensed partner blood bank.",
    icon: IconDroplet,
  },
]

export const AID_POINTS: { label: string; icon: TablerIcon }[] = [
  { label: "Verified support", icon: IconRosetteDiscountCheck },
  { label: "Paid directly to hospital", icon: IconBuildingBank },
  { label: "Fast response", icon: IconBolt },
]

export const FEATURED_CAMP = {
  eyebrow: "Featured Campaign · Yavatmal",
  title: "Yavatmal Voluntary Blood Donation Drive",
  description:
    "Partnering with VNMC Hospital and Sankalp Blood Bank to keep emergency blood units ready across Yavatmal district.",
  /** Free Unsplash photo (Unsplash License); swap for a real camp photo. */
  image: {
    src: "https://images.unsplash.com/photo-1536856136534-bb679c52a9aa",
    alt: "Volunteer donor giving blood at a community donation camp",
  },
}

export type Camp = {
  name: string
  startDate: string
  endDate: string
  dateLabel: string
  address: string
  city: string
  partner: string
}

export const UPCOMING_CAMPS: Camp[] = [
  {
    name: "Koramangala Hall Camp",
    startDate: "2026-12-07T09:00:00+05:30",
    endDate: "2026-12-07T16:00:00+05:30",
    dateLabel: "Sun, 07 Dec · 09:00 AM – 04:00 PM",
    address: "4th Block, Koramangala",
    city: "Bengaluru",
    partner: "St. John’s Blood Bank",
  },
  {
    name: "Connaught Place Drive",
    startDate: "2026-12-10T10:00:00+05:30",
    endDate: "2026-12-10T17:00:00+05:30",
    dateLabel: "Wed, 10 Dec · 10:00 AM – 05:00 PM",
    address: "Block B, Inner Circle",
    city: "New Delhi",
    partner: "AIIMS Transfusion Unit",
  },
  {
    name: "Bandra West Youth Camp",
    startDate: "2026-12-13T09:30:00+05:30",
    endDate: "2026-12-13T15:30:00+05:30",
    dateLabel: "Sat, 13 Dec · 09:30 AM – 03:30 PM",
    address: "Hill Road, Bandra West",
    city: "Mumbai",
    partner: "Tata Memorial Centre",
  },
]
