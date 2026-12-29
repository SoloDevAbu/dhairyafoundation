/**
 * CSR (Corporate Social Responsibility) content: public page copy, plus sample
 * projects, events and annual reports.
 *
 * The public page only takes a company's donation request (`csr-requests.ts`).
 * Projects, events and reports are not needed for now: their admin pages are
 * hidden from the menu and their sample data must not be shown publicly.
 */

import type { Tone } from "@/lib/admin-dashboard-content"

export const CSR_LAST_REVIEWED = "2026-12-28"

/** Foundation's registered name, used on agreements and reports. */
export const CSR_LEGAL_NAME = "Dhairya Social Welfare Foundation"

/** CSR desk contact shown on the public page. */
export const CSR_CONTACT_EMAIL = "csr@dhairyafoundation.org"

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
})

/** ₹12,50,000 style amount. */
export const formatInr = (rupees: number) => INR.format(rupees)

/** Short amount for cards: ₹12.5 L, ₹1.2 Cr, ₹45,000. */
export function formatInrShort(rupees: number) {
  if (rupees >= 1_00_00_000) return `₹${+(rupees / 1_00_00_000).toFixed(2)} Cr`
  if (rupees >= 1_00_000) return `₹${+(rupees / 1_00_000).toFixed(1)} L`
  return formatInr(rupees)
}

const DATE = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
})

/** 18 Dec 2026 (IST). */
export const formatCsrDate = (iso: string) => DATE.format(new Date(iso))

// ---------------------------------------------------------------------------
// Public page copy
// ---------------------------------------------------------------------------

export const CSR_PROCESS_STEPS = [
  {
    title: "Send the form",
    description:
      "Tell us your company's name, a contact person and the amount you have in mind.",
  },
  {
    title: "We call you",
    description:
      "Our team calls or emails your contact person to answer questions.",
  },
  {
    title: "We share our documents",
    description: `You receive ${CSR_LEGAL_NAME}'s registration documents so your team can complete its checks.`,
  },
  {
    title: "You donate by bank transfer",
    description:
      "Your company pays by NEFT or RTGS to the foundation's bank account. We never ask for cash or payment to a personal account.",
  },
] as const

export const CSR_FAQS = [
  {
    question:
      "Does our CSR spend with Dhairya Foundation fall under Schedule VII?",
    answer:
      "Our blood donation, ambulance access and medical aid work falls under 'promoting health care including preventive health care' in Schedule VII of the Companies Act, 2013. Your CSR committee makes the final decision.",
  },
  {
    question: "How do we pay?",
    answer:
      "Only by NEFT or RTGS from your company's bank account to the foundation's bank account. Our team shares the bank details on our letterhead after speaking with you.",
  },
  {
    question: "Is sending the form a commitment?",
    answer:
      "No. The form only starts a conversation. The amount is an estimate and you can change it later.",
  },
] as const

// ---------------------------------------------------------------------------
// Projects and events
// ---------------------------------------------------------------------------

export type CsrItemKind = "project" | "event"
export type CsrItemStatus = "open" | "partly_funded" | "funded" | "completed"

export const CSR_STATUS_META: Record<CsrItemStatus, { label: string; tone: Tone }> = {
  open: { label: "Open for sponsors", tone: "primary" },
  partly_funded: { label: "Partly funded", tone: "warning" },
  funded: { label: "Fully funded", tone: "success" },
  completed: { label: "Completed", tone: "neutral" },
}

export const CSR_CATEGORIES = [
  "Blood donation",
  "Ambulance access",
  "Medical aid",
  "Health awareness",
] as const
export type CsrCategory = (typeof CSR_CATEGORIES)[number]

export type CsrItem = {
  id: string
  kind: CsrItemKind
  title: string
  category: CsrCategory
  /** What the money achieves, one sentence. */
  goal: string
  location: string
  city: string
  budgetInr: number
  raisedInr: number
  status: CsrItemStatus
  /** ISO date; for events the event day, for projects the planned start. */
  startDate: string
  endDate?: string
  /** Shown on the public website when true. */
  published: boolean
}

export const CSR_ITEMS: CsrItem[] = [
  {
    id: "blood-storage-yavatmal",
    kind: "project",
    title: "Blood storage refrigerator for Yavatmal rural hospital",
    category: "Blood donation",
    goal: "Keep 200 screened blood units ready near patients in Yavatmal district so families stop travelling 60 km for blood.",
    location: "Rural Hospital, Pusad Road",
    city: "Yavatmal",
    budgetInr: 850_000,
    raisedInr: 320_000,
    status: "partly_funded",
    startDate: "2027-01-15",
    published: true,
  },
  {
    id: "dialysis-aid-fund",
    kind: "project",
    title: "Dialysis aid fund for 40 low-income patients",
    category: "Medical aid",
    goal: "Pay hospitals directly for one year of dialysis sessions for verified patients who cannot afford them.",
    location: "Partner hospitals in Nagpur and Amravati",
    city: "Nagpur",
    budgetInr: 1_800_000,
    raisedInr: 0,
    status: "open",
    startDate: "2027-04-01",
    published: true,
  },
  {
    id: "ambulance-access-villages",
    kind: "project",
    title: "Ambulance access for 60 villages",
    category: "Ambulance access",
    goal: "Subsidise scheduled ambulance trips to district hospitals for dialysis, chemotherapy and delivery check-ups.",
    location: "Darwha and Digras talukas",
    city: "Yavatmal",
    budgetInr: 1_200_000,
    raisedInr: 1_200_000,
    status: "funded",
    startDate: "2026-10-01",
    endDate: "2027-09-30",
    published: true,
  },
  {
    id: "thalassemia-support",
    kind: "project",
    title: "Regular blood for thalassemia children",
    category: "Blood donation",
    goal: "Arrange monthly matched donors and transfusion support for 75 children with thalassemia.",
    location: "Pune city and Pimpri-Chinchwad",
    city: "Pune",
    budgetInr: 650_000,
    raisedInr: 150_000,
    status: "partly_funded",
    startDate: "2027-02-01",
    published: true,
  },
  {
    id: "mega-camp-nagpur",
    kind: "event",
    title: "Mega blood donation camp at your plant",
    category: "Blood donation",
    goal: "Collect 300+ units in one day with a licensed blood bank team, refreshments and donor certificates.",
    location: "Your plant or office, MIDC Butibori",
    city: "Nagpur",
    budgetInr: 180_000,
    raisedInr: 0,
    status: "open",
    startDate: "2027-01-26",
    published: true,
  },
  {
    id: "health-checkup-amravati",
    kind: "event",
    title: "Free health check-up and blood group camp",
    category: "Health awareness",
    goal: "Screen 1,000 villagers for blood group, haemoglobin, sugar and BP, and register willing donors.",
    location: "Zilla Parishad School, Chandur Railway",
    city: "Amravati",
    budgetInr: 240_000,
    raisedInr: 90_000,
    status: "partly_funded",
    startDate: "2027-02-14",
    published: true,
  },
  {
    id: "womens-anaemia-drive",
    kind: "event",
    title: "Women's anaemia awareness drive",
    category: "Health awareness",
    goal: "Test haemoglobin for 800 women and girls and link those with anaemia to treatment.",
    location: "Ward offices, Pune",
    city: "Pune",
    budgetInr: 150_000,
    raisedInr: 0,
    status: "open",
    startDate: "2027-03-08",
    published: false,
  },
]

// ---------------------------------------------------------------------------
// Completed CSR events (impact gallery)
// ---------------------------------------------------------------------------

export type CsrPhoto = { src: string; alt: string }

export type CompletedCsrEvent = {
  id: string
  title: string
  date: string
  location: string
  city: string
  /** Illustrative sponsor name. */
  partner: string
  summary: string
  impact: { label: string; value: string }[]
  photos: CsrPhoto[]
  /** File name of the event impact report (PDF), if uploaded. */
  impactReport?: string
  /** Financial year whose annual report covers this event, e.g. "2025-26". */
  financialYear: string
  published: boolean
}

/** Free Unsplash photos (Unsplash License); swap for real event photos. */
const PHOTO = {
  donor: {
    src: "https://images.unsplash.com/photo-1615461066159-fea0960485d5",
    alt: "Healthcare worker drawing blood from a donor at a CSR camp",
  },
  drive: {
    src: "https://images.unsplash.com/photo-1536856136534-bb679c52a9aa",
    alt: "Employee volunteer donating blood at a company blood drive",
  },
  ambulance: {
    src: "https://images.unsplash.com/photo-1619025873875-59dfdd2bbbd6",
    alt: "Ambulance on its way to a district hospital",
  },
  care: {
    src: "https://images.unsplash.com/photo-1582560475093-ba66accbc424",
    alt: "Health worker checking a patient during a free check-up camp",
  },
} satisfies Record<string, CsrPhoto>

export const COMPLETED_CSR_EVENTS: CompletedCsrEvent[] = [
  {
    id: "evt-2026-09-yavatmal",
    title: "Employee blood donation drive",
    date: "2026-09-21",
    location: "MIDC Lohara",
    city: "Yavatmal",
    partner: "Example Agro Industries Pvt Ltd",
    summary:
      "Staff from three shifts donated blood in one day. Units went to the district blood bank ahead of the dengue season.",
    impact: [
      { label: "Units collected", value: "286" },
      { label: "First-time donors", value: "142" },
      { label: "Volunteers", value: "38" },
    ],
    photos: [PHOTO.drive, PHOTO.donor],
    impactReport: "yavatmal-drive-sep-2026.pdf",
    financialYear: "2026-27",
    published: true,
  },
  {
    id: "evt-2026-02-amravati",
    title: "Village health check-up camp",
    date: "2026-02-08",
    location: "Gram Panchayat Hall, Morshi",
    city: "Amravati",
    partner: "Sample Engineering Works Ltd",
    summary:
      "Free check-ups for villagers, with blood group testing and donor registration. Patients with high sugar or BP were referred to the PHC.",
    impact: [
      { label: "People screened", value: "1,140" },
      { label: "Donors registered", value: "212" },
      { label: "Referred for care", value: "96" },
    ],
    photos: [PHOTO.care, PHOTO.donor],
    impactReport: "morshi-health-camp-feb-2026.pdf",
    financialYear: "2025-26",
    published: true,
  },
  {
    id: "evt-2025-11-pune",
    title: "Thalassemia day donor drive",
    date: "2025-11-16",
    location: "IT Park, Hinjewadi Phase 1",
    city: "Pune",
    partner: "Demo Software Services Pvt Ltd",
    summary:
      "A one-day drive at a company campus collected matched units reserved for children with thalassemia in Pune.",
    impact: [
      { label: "Units collected", value: "198" },
      { label: "Children supported", value: "64" },
      { label: "Employee volunteers", value: "45" },
    ],
    photos: [PHOTO.drive, PHOTO.ambulance],
    impactReport: "hinjewadi-thalassemia-nov-2025.pdf",
    financialYear: "2025-26",
    published: true,
  },
  {
    id: "evt-2026-11-nagpur",
    title: "Ambulance access day for dialysis patients",
    date: "2026-11-30",
    location: "Kamptee Road",
    city: "Nagpur",
    partner: "Example Logistics Pvt Ltd",
    summary: "Subsidised trips for dialysis patients from surrounding villages.",
    impact: [
      { label: "Trips subsidised", value: "54" },
      { label: "Patients", value: "31" },
    ],
    photos: [PHOTO.ambulance],
    financialYear: "2026-27",
    published: false,
  },
]

// ---------------------------------------------------------------------------
// Annual CSR / impact reports (one PDF per financial year)
// ---------------------------------------------------------------------------

export type AnnualReport = {
  /** Indian financial year, April–March: "2025-26". */
  financialYear: string
  /** PDF served from /public, or a local object URL after a mock upload. */
  fileUrl?: string
  fileName?: string
  fileSizeKb?: number
  /** ISO date the current file was uploaded. */
  uploadedAt?: string
  eventsCovered: number
  amountUtilisedInr: number
  published: boolean
}

export const ANNUAL_REPORTS: AnnualReport[] = [
  {
    financialYear: "2026-27",
    eventsCovered: 6,
    amountUtilisedInr: 0,
    published: false,
  },
  {
    financialYear: "2025-26",
    fileUrl: "/reports/csr/dhairya-csr-impact-report-2025-26.pdf",
    fileName: "dhairya-csr-impact-report-2025-26.pdf",
    fileSizeKb: 1,
    uploadedAt: "2026-06-12",
    eventsCovered: 14,
    amountUtilisedInr: 3_460_000,
    published: true,
  },
  {
    financialYear: "2024-25",
    fileUrl: "/reports/csr/dhairya-csr-impact-report-2024-25.pdf",
    fileName: "dhairya-csr-impact-report-2024-25.pdf",
    fileSizeKb: 1,
    uploadedAt: "2025-07-02",
    eventsCovered: 9,
    amountUtilisedInr: 2_115_000,
    published: true,
  },
]

/** "2025-26" → "FY 2025–26". */
export function fyLabel(fy: string) {
  const [start = "", end = ""] = fy.split("-")
  return `FY ${start}–${end}`
}

/** "2025-26" → "Apr 2025 – Mar 2026". */
export function fyRange(fy: string) {
  const [start = "", end = ""] = fy.split("-")
  return `Apr ${start} – Mar ${start.slice(0, 2)}${end}`
}
