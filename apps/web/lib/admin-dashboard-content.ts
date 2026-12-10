// Sample data for the admin Operations Dashboard.
// TODO(data): replace with Supabase queries once the admin APIs exist.

export type Tone = "primary" | "tertiary" | "success" | "warning" | "neutral"

export type KpiIcon =
  | "users"
  | "clipboard"
  | "asterisk"
  | "phone"
  | "circle-check"
  | "device-mobile"
  | "truck"
  | "shield"
  | "arrows"
  | "currency"
  | "file-plus"
  | "file-search"
  | "user-dollar"
  | "building-bank"
  | "wallet"

export type Kpi = {
  label: string
  value: string
  note: string
  /** Optional icon tile on the right. */
  icon?: KpiIcon
  /** Colour of the icon tile (defaults to the note colour). */
  iconTone?: Tone
  /** Colour of the note line. */
  noteTone: Tone
  /** Colour the value itself (urgent or headline metrics). */
  valueTone?: Tone
  /** Render the value in the monospace face (ledgers, amounts). */
  mono?: boolean
}

export type BarDatum = { label: string; value: number }

export type BreakdownItem = {
  label: string
  value: number
  tone: Tone
}

export type StatusCount = { label: string; count: number; tone: Tone }

export type CriticalAidApplication = {
  id: string
  patient: string
  amount: string
  hospital: string
  details: string
  phone: string
}

export type UrgentBloodRequest = {
  id: string
  bloodGroup: string
  tone: Tone
  hospital: string
  units: number
  details: string
  phone: string
}

/** Plain text, or a fragment rendered bold. */
export type ActivityPart = string | { strong: string }

export type ActivityItem = {
  id: string
  parts: ActivityPart[]
  time: string
  tone: Tone
}

/** Signed-in admin. TODO(auth): read from the Supabase session and profiles row. */
export const ADMIN_USER = {
  name: "Dr. Rajesh Mehta",
  role: "Super Admin",
  email: "rajesh.mehta@dhairyafoundation.org",
  /** 10-digit Indian mobile, without +91. */
  phone: "9822012345",
  desk: "Yavatmal Coordination Desk",
  /** YYYY-MM-DD */
  memberSince: "2024-06-03",
  lastSignIn: "Today, 09:14 AM · Chrome on Windows",
}

export const OPERATIONS_KPIS: Kpi[] = [
  {
    label: "Total Donors",
    value: "48,320",
    note: "+312 this week",
    icon: "users",
    iconTone: "primary",
    noteTone: "success",
  },
  {
    label: "Pending Donor Applications",
    value: "64",
    note: "18 awaiting verification",
    icon: "clipboard",
    iconTone: "warning",
    noteTone: "warning",
  },
  {
    label: "Active Blood Requests",
    value: "19",
    note: "7 Critical (< 1 hr)",
    icon: "asterisk",
    iconTone: "primary",
    noteTone: "primary",
    valueTone: "primary",
  },
  {
    label: "Donors Contacted Today",
    value: "42",
    note: "18 agreed to donate",
    icon: "phone",
    iconTone: "primary",
    noteTone: "success",
  },
  {
    label: "Requests Fulfilled This Month",
    value: "142",
    note: "91% matched in < 4 hrs",
    icon: "circle-check",
    iconTone: "success",
    noteTone: "success",
  },
  {
    label: "Ambulance App Users",
    value: "18,940",
    note: "+420 this month",
    icon: "device-mobile",
    iconTone: "tertiary",
    noteTone: "success",
  },
  {
    label: "Total Riders (Drivers)",
    value: "246",
    note: "142 Online Now",
    icon: "truck",
    iconTone: "tertiary",
    noteTone: "success",
  },
  {
    label: "Pending Rider Approvals",
    value: "12",
    note: "Documents under review",
    icon: "shield",
    iconTone: "warning",
    noteTone: "warning",
  },
  {
    label: "Today's Bookings",
    value: "87",
    note: "14 Active Trips",
    icon: "arrows",
    iconTone: "success",
    noteTone: "success",
  },
  {
    label: "Today's Donations",
    value: "₹1,48,500",
    note: "94 Razorpay TXNs",
    icon: "currency",
    iconTone: "success",
    noteTone: "success",
  },
]

export const DONATIONS_7_DAYS: BarDatum[] = [
  { label: "Mon", value: 98_000 },
  { label: "Tue", value: 112_000 },
  { label: "Wed", value: 104_000 },
  { label: "Thu", value: 151_000 },
  { label: "Fri", value: 138_000 },
  { label: "Sat", value: 176_000 },
  { label: "Sun", value: 162_500 },
]

export const BOOKINGS_PER_DAY: BarDatum[] = [
  { label: "Mon", value: 62 },
  { label: "Tue", value: 71 },
  { label: "Wed", value: 66 },
  { label: "Thu", value: 85 },
  { label: "Fri", value: 79 },
  { label: "Sat", value: 87 },
  { label: "Sun", value: 87 },
]

export const REQUESTS_BY_BLOOD_GROUP: BreakdownItem[] = [
  { label: "O+", value: 54, tone: "primary" },
  { label: "B+", value: 41, tone: "primary" },
  { label: "A+", value: 29, tone: "primary" },
  { label: "O-", value: 18, tone: "warning" },
  { label: "B-", value: 11, tone: "warning" },
  { label: "AB+", value: 9, tone: "tertiary" },
  { label: "A-", value: 6, tone: "tertiary" },
  { label: "AB-", value: 3, tone: "tertiary" },
]

export const REQUESTS_BY_CITY: BreakdownItem[] = [
  { label: "Yavatmal", value: 62, tone: "primary" },
  { label: "Pune", value: 43, tone: "primary" },
  { label: "Bengaluru", value: 31, tone: "tertiary" },
  { label: "New Delhi", value: 22, tone: "tertiary" },
  { label: "Nagpur", value: 13, tone: "success" },
]

export const NEW_REGISTRATIONS: BreakdownItem[] = [
  { label: "Voluntary Blood Donors", value: 312, tone: "primary" },
  { label: "Ambulance App Users", value: 198, tone: "tertiary" },
  { label: "Ambulance Riders", value: 24, tone: "success" },
]

export const MEDICAL_AID_KPIS: Kpi[] = [
  {
    label: "New Aid Applications",
    value: "14",
    note: "4 Critical ICU cases",
    icon: "file-plus",
    iconTone: "primary",
    noteTone: "primary",
    valueTone: "primary",
  },
  {
    label: "Under Verification",
    value: "22",
    note: "9 awaiting hospital call",
    icon: "file-search",
    iconTone: "warning",
    noteTone: "warning",
  },
  {
    label: "Approved This Month",
    value: "39",
    note: "Avg decision: 16 hrs",
    icon: "circle-check",
    iconTone: "success",
    noteTone: "success",
  },
  {
    label: "Total Amount Sanctioned",
    value: "₹18,25,000",
    note: "This month (39 cases)",
    icon: "user-dollar",
    iconTone: "tertiary",
    noteTone: "neutral",
  },
  {
    label: "Total Amount Disbursed",
    value: "₹14,85,000",
    note: "100% Direct to Hospitals",
    icon: "building-bank",
    iconTone: "success",
    noteTone: "success",
  },
  {
    label: "Fund Balance Available",
    value: "₹24,60,000",
    note: "Dedicated Medical Aid Pool",
    icon: "wallet",
    iconTone: "primary",
    noteTone: "neutral",
    valueTone: "success",
  },
]

/** Values in lakhs (₹). */
export const AID_DISBURSED_BY_MONTH: BarDatum[] = [
  { label: "Jul", value: 8.4 },
  { label: "Aug", value: 9.6 },
  { label: "Sep", value: 8.9 },
  { label: "Oct", value: 11.2 },
  { label: "Nov", value: 13.8 },
  { label: "Dec", value: 14.85 },
]

export const AID_BY_DISEASE: BreakdownItem[] = [
  { label: "Cardiac", value: 34, tone: "primary" },
  { label: "NICU / Pediatric", value: 24, tone: "tertiary" },
  { label: "Oncology", value: 18, tone: "warning" },
  { label: "Trauma / Ortho", value: 14, tone: "success" },
]

export const AID_BY_STATUS: StatusCount[] = [
  { label: "New", count: 14, tone: "primary" },
  { label: "Under Verification", count: 22, tone: "warning" },
  { label: "Committee Review", count: 9, tone: "tertiary" },
  { label: "Approved (Pending Pay)", count: 11, tone: "success" },
]

export const CRITICAL_AID_APPLICATIONS: CriticalAidApplication[] = [
  {
    id: "AID-2026-0418",
    patient: "Ramesh Kulkarni",
    amount: "₹1,20,000",
    hospital: "Criticare Hospital, Yavatmal",
    details: "Cardiac Bypass (CABG) · ICU Bed 4",
    phone: "+919800000418",
  },
  {
    id: "AID-2026-0417",
    patient: "Sunita More",
    amount: "₹85,000",
    hospital: "Sahyadri Specialty, Pune",
    details: "Neonatal ICU Care · Committee Review",
    phone: "+919800000417",
  },
]

export const URGENT_BLOOD_REQUESTS: UrgentBloodRequest[] = [
  {
    id: "REQ-9041",
    bloodGroup: "O-",
    tone: "primary",
    hospital: "VNMC Hospital, Yavatmal",
    units: 2,
    details: "Trauma ICU · 6 mins ago",
    phone: "+919800009041",
  },
  {
    id: "REQ-9039",
    bloodGroup: "B-",
    tone: "warning",
    hospital: "Criticare Yavatmal",
    units: 1,
    details: "Cardiac Surgery · 18 mins ago",
    phone: "+919800009039",
  },
]

export const RECENT_ACTIVITY: ActivityItem[] = [
  {
    id: "a1",
    parts: [
      { strong: "Kavita Deshmukh" },
      " approved donor application ",
      { strong: "#DON-4412" },
    ],
    time: "4m ago",
    tone: "success",
  },
  {
    id: "a2",
    parts: [
      "Ambulance ",
      { strong: "MH-29-AB-1042" },
      " dispatched to Civil Lines",
    ],
    time: "11m ago",
    tone: "primary",
  },
  {
    id: "a3",
    parts: [
      "Rider ",
      { strong: "Suresh Patil" },
      " uploaded Police Verification PDF",
    ],
    time: "19m ago",
    tone: "warning",
  },
  {
    id: "a4",
    parts: ["Razorpay donation ", { strong: "₹5,000" }, " (80G issued)"],
    time: "27m ago",
    tone: "tertiary",
  },
]
