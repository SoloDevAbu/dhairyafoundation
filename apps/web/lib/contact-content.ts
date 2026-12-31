import {
  IconBuildingHospital,
  IconClock,
  IconMail,
  IconMapPin,
  IconPhone,
  type TablerIcon,
} from "@tabler/icons-react"

import { SITE } from "@/lib/site-content"

/** Contact page content. The name, address and email are in `SITE`. */
export type ContactChannel = {
  title: string
  icon: TablerIcon
  lines: { label: string; href?: string; mono?: boolean }[]
}

export const CONTACT_CHANNELS: ContactChannel[] = [
  {
    title: "Yavatmal Office",
    icon: IconMapPin,
    lines: [{ label: SITE.address, href: SITE.addressHref }],
  },
  {
    title: "Email Support",
    icon: IconMail,
    lines: [{ label: SITE.email, href: `mailto:${SITE.email}` }],
  },
  {
    title: "24/7 Helpline",
    icon: IconPhone,
    lines: [
      {
        label: SITE.helpline,
        href: SITE.helplineHref,
        mono: true,
      },
    ],
  },
]

export const CONTACT_DESK = {
  eyebrow: "Get in Touch",
  title: "Yavatmal & National Blood Desk",
  description:
    "Reach out to organize a blood donation camp, partner your hospital blood bank, or ask about donor eligibility.",
  details: [
    {
      title: "Desk Hours",
      icon: IconClock,
      lines: [
        "Emergency Blood Desk: 24/7 (All Days)",
        "Office & Camp Planning: Mon – Sat, 9 AM – 7 PM",
      ],
    },
    {
      title: "Yavatmal Partner Centres",
      icon: IconBuildingHospital,
      lines: [
        "VNMC Hospital · Civil Hospital · Sankalp Blood Bank · Jankalyan Blood Bank",
      ],
    },
  ] satisfies { title: string; icon: TablerIcon; lines: string[] }[],
}
