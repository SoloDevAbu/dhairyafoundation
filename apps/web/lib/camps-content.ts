import {
  IconCertificate,
  IconClockHour4,
  IconHeartbeat,
} from "@tabler/icons-react"

import type { Camp, Highlight } from "@/lib/site-content"

/**
 * Camps & Events page content.
 *
 * Photos are free Unsplash images (Unsplash License: free for commercial use,
 * no attribution required). Camp names, dates, venues, partners and slot
 * counts are PLACEHOLDERS from the design mockup: replace them with confirmed
 * camp details before launch.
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
}

/** Where "Register" / "Pre-register" buttons go until online slot booking exists. */
export const CAMP_REGISTER_HREF = "/contact"

export const FEATURED_DRIVE = {
  eyebrow: "Featured Drive",
  title: "Yavatmal Mega Voluntary Blood Camp",
  description:
    "Join our flagship community drive in partnership with VNMC Hospital and Sankalp Blood Bank. Walk-in haemoglobin screening and refreshments provided for every donor.",
  startDate: "2026-12-07T09:00:00+05:30",
  endDate: "2026-12-07T16:00:00+05:30",
  dateLabel: "Mon, 07 Dec · 9 AM – 4 PM",
  venue: "Civil Lines Hall",
  city: "Yavatmal",
  partner: "VNMC Hospital & Sankalp Blood Bank",
  slotsReserved: 142,
  slotsTotal: 200,
}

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

export const CAMPS: Camp[] = [
  {
    name: "VNMC Campus Youth Drive",
    startDate: "2026-12-10T10:00:00+05:30",
    endDate: "2026-12-10T16:00:00+05:30",
    dateLabel: "Thu, 10 Dec · 10:00 AM – 04:00 PM",
    address: "Shri Vasantrao Naik Medical College",
    city: "Yavatmal",
    partner: "Civil Hospital Blood Bank",
  },
  {
    name: "Dhamangaon Road Civic Camp",
    startDate: "2026-12-13T09:30:00+05:30",
    endDate: "2026-12-13T15:30:00+05:30",
    dateLabel: "Sun, 13 Dec · 09:30 AM – 03:30 PM",
    address: "Sankalp Bhavan, Dhamangaon Road",
    city: "Yavatmal",
    partner: "Sankalp Blood Bank",
  },
  {
    name: "Connaught Place Corporate Drive",
    startDate: "2026-12-16T10:00:00+05:30",
    endDate: "2026-12-16T17:00:00+05:30",
    dateLabel: "Wed, 16 Dec · 10:00 AM – 05:00 PM",
    address: "Block B, Inner Circle",
    city: "New Delhi",
    partner: "AIIMS Transfusion Unit",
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
