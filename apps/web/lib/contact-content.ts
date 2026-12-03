import {
  IconBuildingHospital,
  IconClock,
  IconMail,
  IconMapPin,
  IconPhone,
  type TablerIcon,
} from "@tabler/icons-react"

import { SITE } from "@/lib/site-content"

/**
 * Contact page content. Address, second email and second phone come from the
 * design mockup: confirm they are real before launch.
 */
export const CONTACT_EMAIL = "help@dhairyafoundation.org"

export type ContactChannel = {
  title: string
  icon: TablerIcon
  lines: { label: string; href?: string; mono?: boolean }[]
}

export const CONTACT_CHANNELS: ContactChannel[] = [
  {
    title: "Yavatmal Coordination Desk",
    icon: IconMapPin,
    lines: [
      {
        label: "Civil Lines, Near VNMC Hospital, Yavatmal 445001, Maharashtra",
        href: "https://www.google.com/maps/search/?api=1&query=Civil+Lines+VNMC+Hospital+Yavatmal+445001",
      },
    ],
  },
  {
    title: "Email Support",
    icon: IconMail,
    lines: [
      { label: CONTACT_EMAIL, href: `mailto:${CONTACT_EMAIL}` },
      {
        label: "yavatmal@dhairyafoundation.org",
        href: "mailto:yavatmal@dhairyafoundation.org",
      },
    ],
  },
  {
    title: "24/7 Helpline",
    icon: IconPhone,
    lines: [
      {
        label: SITE.helpline,
        href: `tel:${SITE.helpline.replaceAll("-", "")}`,
        mono: true,
      },
      { label: "+91 7232-240-108", href: "tel:+917232240108", mono: true },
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
