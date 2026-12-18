/**
 * CSR (Corporate Social Responsibility) partnership content: public page copy
 * and sample data for the admin CSR screens.
 *
 * TODO(data): no CSR backend exists yet. Projects, company requests, funding
 * records and annual reports are mock data until CSR tables, RPCs and a private
 * Storage bucket for agreements / reports are specified in a backend phase.
 * Company names below are illustrative samples, not real partners.
 */

import type { Tone } from "@/lib/admin-dashboard-content"

export const CSR_LAST_REVIEWED = "2026-12-18"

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

export const CSR_WAYS = [
  {
    title: "Fund our ongoing work",
    description:
      "Support blood donor outreach, medical emergency aid and scheduled ambulance access across Vidarbha and Pune with an annual CSR grant.",
  },
  {
    title: "Sponsor a project",
    description:
      "Pick one project below, such as a blood storage unit or a dialysis aid fund, and fund it in full or in part. We report on it separately.",
  },
  {
    title: "Sponsor a CSR event",
    description:
      "Host a blood donation camp or health check-up drive at your plant, office or a village you choose. Your employees can volunteer on the day.",
  },
  {
    title: "Employee volunteering",
    description:
      "Combine funding with staff volunteering at camps and awareness drives, with hours logged in the impact report.",
  },
] as const

export const CSR_PROCESS_STEPS = [
  {
    title: "Send a sponsor request",
    description:
      "Choose a project or event and tell us your proposed amount. It takes two minutes and commits you to nothing.",
  },
  {
    title: "Our CSR team contacts you",
    description:
      "Within 3 working days we call or email the contact person to discuss scope, timelines and reporting needs.",
  },
  {
    title: "Agreement and verification",
    description: `We sign a CSR agreement (MoU) and share ${CSR_LEGAL_NAME}'s registration documents, CSR-1 details and audited accounts so your team can complete due diligence.`,
  },
  {
    title: "Funding by bank transfer",
    description:
      "You transfer the agreed amount to the foundation's bank account by NEFT or RTGS only. We never ask for cash or payment to a personal account.",
  },
  {
    title: "Progress and impact reports",
    description:
      "You receive progress reports with photos during the project and a utilisation certificate at the end, for your board's CSR report.",
  },
] as const

export const CSR_FAQS = [
  {
    question: "Does our CSR spend with Dhairya Foundation fall under Schedule VII?",
    answer:
      "Our blood donation, ambulance access and medical aid work falls under 'promoting health care including preventive health care' in Schedule VII of the Companies Act, 2013. Your CSR committee makes the final decision; we share all documents it needs.",
  },
  {
    question: "How do we pay?",
    answer:
      "Only by NEFT or RTGS from your company's bank account to the foundation's bank account named in the signed agreement. We share bank details on our letterhead after the agreement, never over a phone call or chat message.",
  },
  {
    question: "What reports do we receive?",
    answer:
      "Progress reports with photos during the project, a utilisation certificate after the funds are spent, and the foundation's annual CSR impact report for the financial year.",
  },
  {
    question: "Can we sponsor part of a project?",
    answer:
      "Yes. Many projects are funded by more than one company. The project card shows how much is still needed, and your share is reported separately.",
  },
  {
    question: "Is submitting the sponsor request a commitment?",
    answer:
      "No. The request only starts a conversation. Nothing is binding until both sides sign the CSR agreement.",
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

export const PUBLIC_CSR_ITEMS = CSR_ITEMS.filter(
  (i) => i.published && i.status !== "completed"
)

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

export const PUBLIC_COMPLETED_EVENTS = COMPLETED_CSR_EVENTS.filter((e) => e.published)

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

export const PUBLIC_ANNUAL_REPORTS = ANNUAL_REPORTS.filter(
  (r) => r.published && r.fileUrl
)

// ---------------------------------------------------------------------------
// Company sponsor requests and partnerships (admin)
// ---------------------------------------------------------------------------

export type CsrRequestStatus =
  | "new"
  | "in_discussion"
  | "approved"
  | "funded"
  | "declined"

export const CSR_REQUEST_TABS: CsrRequestStatus[] = [
  "new",
  "in_discussion",
  "approved",
  "funded",
  "declined",
]

export const CSR_REQUEST_STATUS_META: Record<
  CsrRequestStatus,
  { label: string; tone: Tone }
> = {
  new: { label: "New", tone: "primary" },
  in_discussion: { label: "In discussion", tone: "tertiary" },
  approved: { label: "Approved", tone: "warning" },
  funded: { label: "Funded", tone: "success" },
  declined: { label: "Declined", tone: "neutral" },
}

export type CsrNote = { at: string; author: string; text: string }

export type CsrTransfer = {
  date: string
  mode: "NEFT" | "RTGS"
  /** Bank UTR / transaction reference. */
  reference: string
  amountInr: number
}

export type CsrDocument = {
  kind: "agreement" | "verification" | "utilisation" | "progress"
  name: string
  uploadedAt: string
}

export type CsrProgressReport = {
  id: string
  title: string
  due: string
  /** ISO date sent to the company, null while pending. */
  sentAt: string | null
}

export type CsrVerificationItem = { label: string; done: boolean }

export type CsrRequest = {
  id: string
  createdAt: string
  company: string
  contactPerson: string
  email: string
  phone: string
  itemId: string
  proposedAmountInr: number
  /** Amount in the signed agreement, once agreed. */
  agreedAmountInr?: number
  status: CsrRequestStatus
  declineReason?: string
  agreementSignedAt?: string
  verification: CsrVerificationItem[]
  transfers: CsrTransfer[]
  documents: CsrDocument[]
  progressReports: CsrProgressReport[]
  notes: CsrNote[]
}

const VERIFICATION = (done: number): CsrVerificationItem[] =>
  [
    "Company CIN and board CSR resolution received",
    "Foundation's 12A, 80G and CSR-1 documents shared",
    "Bank account confirmed on foundation letterhead",
    "Project budget and milestones signed off",
  ].map((label, i) => ({ label, done: i < done }))

export const CSR_REQUESTS: CsrRequest[] = [
  {
    id: "CSR-1048",
    createdAt: "2026-12-16T11:20:00+05:30",
    company: "Example Agro Industries Pvt Ltd",
    contactPerson: "Meera Kulkarni",
    email: "csr@example-agro.test",
    phone: "+91 98220 11223",
    itemId: "blood-storage-yavatmal",
    proposedAmountInr: 300_000,
    status: "new",
    verification: VERIFICATION(0),
    transfers: [],
    documents: [],
    progressReports: [],
    notes: [],
  },
  {
    id: "CSR-1047",
    createdAt: "2026-12-14T15:05:00+05:30",
    company: "Sample Textiles Ltd",
    contactPerson: "Rohan Deshmukh",
    email: "rohan.d@sample-textiles.test",
    phone: "+91 90110 44556",
    itemId: "mega-camp-nagpur",
    proposedAmountInr: 180_000,
    status: "new",
    verification: VERIFICATION(0),
    transfers: [],
    documents: [],
    progressReports: [],
    notes: [],
  },
  {
    id: "CSR-1044",
    createdAt: "2026-12-02T10:40:00+05:30",
    company: "Demo Software Services Pvt Ltd",
    contactPerson: "Ananya Iyer",
    email: "ananya@demo-software.test",
    phone: "+91 99870 55331",
    itemId: "thalassemia-support",
    proposedAmountInr: 500_000,
    status: "in_discussion",
    verification: VERIFICATION(1),
    transfers: [],
    documents: [],
    progressReports: [],
    notes: [
      {
        at: "2026-12-04T12:00:00+05:30",
        author: "CSR desk",
        text: "Call with Ananya. They want quarterly reports and employee volunteering at 2 camps. Sending draft MoU.",
      },
    ],
  },
  {
    id: "CSR-1041",
    createdAt: "2026-11-18T09:15:00+05:30",
    company: "Sample Engineering Works Ltd",
    contactPerson: "Vikram Patil",
    email: "vikram.patil@sample-eng.test",
    phone: "+91 98500 77881",
    itemId: "health-checkup-amravati",
    proposedAmountInr: 150_000,
    agreedAmountInr: 150_000,
    status: "approved",
    agreementSignedAt: "2026-12-05",
    verification: VERIFICATION(3),
    transfers: [],
    documents: [
      { kind: "agreement", name: "MoU-CSR-1041-signed.pdf", uploadedAt: "2026-12-05" },
      { kind: "verification", name: "board-csr-resolution.pdf", uploadedAt: "2026-12-03" },
    ],
    progressReports: [
      { id: "pr-1", title: "Pre-event plan", due: "2027-01-31", sentAt: null },
      { id: "pr-2", title: "Event impact report", due: "2027-03-15", sentAt: null },
    ],
    notes: [
      {
        at: "2026-12-05T16:30:00+05:30",
        author: "CSR desk",
        text: "MoU signed. Waiting for RTGS from their finance team.",
      },
    ],
  },
  {
    id: "CSR-1036",
    createdAt: "2026-08-22T14:00:00+05:30",
    company: "Example Logistics Pvt Ltd",
    contactPerson: "Sanjay Wankhede",
    email: "sanjay.w@example-logistics.test",
    phone: "+91 97640 22110",
    itemId: "ambulance-access-villages",
    proposedAmountInr: 1_200_000,
    agreedAmountInr: 1_200_000,
    status: "funded",
    agreementSignedAt: "2026-09-10",
    verification: VERIFICATION(4),
    transfers: [
      { date: "2026-09-18", mode: "RTGS", reference: "SBINR52026091800412", amountInr: 600_000 },
      { date: "2026-12-01", mode: "RTGS", reference: "SBINR52026120100977", amountInr: 600_000 },
    ],
    documents: [
      { kind: "agreement", name: "MoU-CSR-1036-signed.pdf", uploadedAt: "2026-09-10" },
      { kind: "verification", name: "csr-1-and-12a-80g.pdf", uploadedAt: "2026-09-02" },
      { kind: "progress", name: "progress-q2-fy2026-27.pdf", uploadedAt: "2026-11-05" },
    ],
    progressReports: [
      { id: "pr-1", title: "Q2 progress (Jul–Sep)", due: "2026-10-31", sentAt: "2026-11-05" },
      { id: "pr-2", title: "Q3 progress (Oct–Dec)", due: "2027-01-31", sentAt: null },
      { id: "pr-3", title: "Utilisation certificate", due: "2027-10-31", sentAt: null },
    ],
    notes: [
      {
        at: "2026-12-01T18:10:00+05:30",
        author: "Accounts",
        text: "Second tranche received. Receipt sent to the company.",
      },
    ],
  },
  {
    id: "CSR-1030",
    createdAt: "2026-07-03T13:00:00+05:30",
    company: "Sample Retail Chain Ltd",
    contactPerson: "Pooja Shah",
    email: "pooja.shah@sample-retail.test",
    phone: "+91 98190 66554",
    itemId: "dialysis-aid-fund",
    proposedAmountInr: 50_000,
    status: "declined",
    declineReason:
      "Company wanted branding on patient documents, which our medical aid policy does not allow.",
    verification: VERIFICATION(0),
    transfers: [],
    documents: [],
    progressReports: [],
    notes: [],
  },
]

export const csrItemTitle = (id: string) =>
  CSR_ITEMS.find((i) => i.id === id)?.title ?? id
