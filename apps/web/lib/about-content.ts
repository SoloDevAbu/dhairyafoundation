import { IconBolt, IconFridge, type TablerIcon } from "@tabler/icons-react"

/**
 * About page content.
 *
 * Photos are free Unsplash images (Unsplash License: free for commercial use,
 * no attribution required). The team and testimonial people below are
 * PLACEHOLDERS from the design mockup: replace names, roles, quotes and
 * portraits with real, consented details before launch.
 */
export const ABOUT_IMAGES = {
  banner: {
    src: "https://images.unsplash.com/photo-1615461066159-fea0960485d5",
    alt: "",
  },
  introMain: {
    src: "https://images.unsplash.com/photo-1615461066159-fea0960485d5",
    alt: "Healthcare worker drawing blood from a donor at a donation camp",
  },
  introSecondary: {
    src: "https://images.unsplash.com/photo-1536856136534-bb679c52a9aa",
    alt: "Voluntary donor giving blood at a community blood drive",
  },
  networkMain: {
    src: "https://images.unsplash.com/photo-1582560475093-ba66accbc424",
    alt: "Lab technician screening blood samples in a partner blood bank",
  },
  networkSecondary: {
    src: "https://images.unsplash.com/photo-1619025873875-59dfdd2bbbd6",
    alt: "Ambulance transporting a patient to hospital",
  },
}

export const ABOUT_INTRO = {
  eyebrow: "About Us",
  title: "Discover dhairyafoundation Blood Network",
  description:
    "Founded to bridge critical blood shortages across Yavatmal and 28 Indian cities, dhairyafoundation connects verified voluntary donors with hospitals and patient families 24/7.",
  metric: { label: "Voluntary Donor Retention", value: 92 },
  points: [
    "15-Min Emergency Dispatch",
    "Zero Replacement Fee",
    "NAT-Screened Safe Units",
    "24/7 Helpline Support",
  ],
  signature: {
    name: "Dr. Rajesh Mehta",
    role: "Medical Director, dhairyafoundation",
  },
}

export type NetworkFeature = {
  title: string
  description: string
  icon: TablerIcon
}

export const NETWORK = {
  eyebrow: "About Us",
  title: "Explore How Our Yavatmal & National Network Operates",
  description:
    "From VNMC Hospital and Civil Hospital Yavatmal to partner centres across Maharashtra, our coordinators verify every unit and ensure zero-delay delivery.",
  features: [
    {
      title: "Rapid Donor Matching",
      description:
        "Real-time SMS and WhatsApp alerts reach nearby verified donors within seconds of a hospital request.",
      icon: IconBolt,
    },
    {
      title: "Cold-Chain Transport Vans",
      description:
        "Temperature-monitored vans preserve platelets and packed red cells from rural camps to ICU wards.",
      icon: IconFridge,
    },
  ] satisfies NetworkFeature[],
}

export type TeamMember = {
  name: string
  role: string
  photo: string
}

export const TEAM: TeamMember[] = [
  {
    name: "Dr. Rajesh Mehta",
    role: "Medical Director",
    photo: "https://images.unsplash.com/photo-1758691463582-11aea602cd4a",
  },
  {
    name: "Kavita Deshmukh",
    role: "Yavatmal Coordinator",
    photo: "https://images.unsplash.com/photo-1758691462651-611d730c5272",
  },
  {
    name: "Arjun Nair",
    role: "Donor Mobilization Lead",
    photo: "https://images.unsplash.com/photo-1774437678561-c321687f6986",
  },
]

export type Testimonial = {
  name: string
  role: string
  quote: string
}

export const TESTIMONIALS: Testimonial[] = [
  {
    name: "Arjun Nair",
    role: "Voluntary Donor",
    quote:
      "Received an O− alert and reached Sankalp Blood Bank in 20 minutes. Seamless coordination!",
  },
  {
    name: "Kavita Deshmukh",
    role: "Patient Parent",
    quote:
      "dhairyafoundation's coordinators helped us arrange 3 units during a critical surgery at VNMC Hospital!",
  },
  {
    name: "Dr. Rajesh Mehta",
    role: "Transfusion Head",
    quote:
      "Pre-screened donor rosters cut our emergency turnaround time in half with full documentation.",
  },
  {
    name: "Sneha Patil",
    role: "Camp Volunteer",
    quote:
      "Our college camp collected 140 units in one day. The team handled every step, from registration to cold storage.",
  },
]
