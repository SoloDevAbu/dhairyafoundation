import {
  IconCertificate,
  IconClockHour4,
  IconHeartbeat,
} from "@tabler/icons-react"

import type { Highlight } from "@/lib/site-content"

/**
 * Camps & Events page content. The camps themselves come from the database
 * (`lib/public-camps.ts`).
 *
 * Photos are free Unsplash images (Unsplash License: free for commercial use,
 * no attribution required); swap them for real camp photos before launch.
 */
export const CAMPS_IMAGES = {
  banner: {
    src: "https://images.unsplash.com/photo-1536856136534-bb679c52a9aa",
    alt: "",
  },
  featured: {
    src: "https://images.unsplash.com/photo-1615461066159-fea0960485d5",
    alt: "Volunteers registering donors at a community blood donation camp",
  },
  home: {
    src: "https://images.unsplash.com/photo-1536856136534-bb679c52a9aa",
    alt: "Volunteer donor giving blood at a community donation camp",
  },
}

/** Where "Register" / "Pre-register" buttons go until online slot booking exists. */
export const CAMP_REGISTER_HREF = "/contact"

export const CAMP_PERKS: Highlight[] = [
  {
    title: "Free Health Check",
    description:
      "Instant haemoglobin, BP and vitals screening before donation.",
    icon: IconHeartbeat,
  },
  {
    title: "20-Min Process",
    description: "Pre-booked slots keep waiting time under 5 minutes.",
    icon: IconClockHour4,
    featured: true,
  },
  {
    title: "Donor Certificate",
    description:
      "Receive an official NBTC-aligned digital donor card and blood report.",
    icon: IconCertificate,
  },
]

export const CAMP_GALLERY = [
  {
    src: "https://images.unsplash.com/photo-1615461066159-fea0960485d5",
    alt: "Coordinator registering a first-time donor at a camp desk",
    title: "Student Donor Registration",
    caption: "180+ first-time youth donors · Yavatmal",
  },
  {
    src: "https://images.unsplash.com/photo-1536856136534-bb679c52a9aa",
    alt: "Donor giving blood while a nurse monitors the collection",
    title: "Supervised Safe Collection",
    caption: "Sterile single-use kits & medical staff",
  },
  {
    src: "https://images.unsplash.com/photo-1582560475093-ba66accbc424",
    alt: "Lab technician processing collected blood samples",
    title: "Cold-Chain Lab Processing",
    caption: "NAT screening & temperature-logged storage",
  },
]
