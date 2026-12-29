/**
 * Company CSR requests: public form rules, admin labels and sample rows.
 *
 * Simple flow: a company sends the form, the NGO calls and shares documents,
 * the company pays by NEFT/RTGS outside the system, and an admin records it.
 *
 * TODO(data): no backend yet. Replace the sample rows with `csr_requests` and
 * move the form rules to the shared Zod schema once both exist.
 */

import type { Tone } from "@/lib/admin-dashboard-content"

// ---------------------------------------------------------------------------
// Public form
// ---------------------------------------------------------------------------

export const CSR_MESSAGE_MAX = 1000

export const CSR_FORM_FIELDS = [
  "company_name",
  "contact_person",
  "email",
  "phone",
  "amount",
  "message",
] as const
export type CsrFormField = (typeof CSR_FORM_FIELDS)[number]
export type CsrFormErrors = Partial<Record<CsrFormField, string>>

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^(?:\+?91|0)?[6-9]\d{9}$/
/** Whole rupees, with or without Indian-style commas. */
const AMOUNT_RE = /^\d{1,12}$/

/** Rupees typed by a person ("5,00,000"), or null when not a whole number. */
export function parseRupees(value: string): number | null {
  const digits = value.replace(/[₹,\s]/g, "")
  return AMOUNT_RE.test(digits) ? Number(digits) : null
}

/** Validates the CSR form. Returns an empty object when valid. */
export function validateCsrForm(
  data: Partial<Record<CsrFormField, string>>
): CsrFormErrors {
  const errors: CsrFormErrors = {}
  if ((data.company_name ?? "").trim().length < 2)
    errors.company_name = "Enter the company name."
  if ((data.contact_person ?? "").trim().length < 2)
    errors.contact_person = "Enter the contact person's name."
  if (!EMAIL_RE.test((data.email ?? "").trim()))
    errors.email = "Enter a valid work email."
  if (!PHONE_RE.test((data.phone ?? "").replace(/[\s-]/g, "")))
    errors.phone = "Enter a 10-digit Indian mobile number."
  if (!parseRupees(data.amount ?? ""))
    errors.amount = "Enter the amount in whole rupees."
  if ((data.message ?? "").trim().length > CSR_MESSAGE_MAX)
    errors.message = `Keep the message under ${CSR_MESSAGE_MAX} characters.`
  return errors
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export const CSR_REQUEST_STATUSES = [
  "new",
  "in_discussion",
  "received",
  "declined",
] as const
export type CsrRequestStatus = (typeof CSR_REQUEST_STATUSES)[number]

export const CSR_REQUEST_STATUS_META: Record<
  CsrRequestStatus,
  { label: string; tone: Tone }
> = {
  new: { label: "New", tone: "primary" },
  in_discussion: { label: "In discussion", tone: "warning" },
  received: { label: "Donation received", tone: "success" },
  declined: { label: "Declined", tone: "neutral" },
}

/** The bank transfer, recorded once it shows in the bank statement. */
export type CsrPayment = {
  amountInr: number
  /** ISO date (yyyy-mm-dd) the money was credited. */
  receivedOn: string
  /** Bank UTR. */
  bankReference: string
}

/** UTR numbers are 12 to 22 letters or digits (NEFT 16, RTGS 22). */
export const isUtr = (value: string) => /^[A-Z0-9]{12,22}$/.test(value)

export type CsrRequest = {
  reference: string
  createdAt: string
  companyName: string
  contactPerson: string
  email: string
  phone: string
  /** Amount the company proposed in the form. */
  amountInr: number
  message: string | null
  status: CsrRequestStatus
  adminNotes: string
  payment: CsrPayment | null
}

/** Made-up companies, shown only in the admin until the backend exists. */
export const CSR_REQUESTS: CsrRequest[] = [
  {
    reference: "CSR-1004",
    createdAt: "2026-12-16T11:20:00+05:30",
    companyName: "Example Agro Industries Pvt Ltd",
    contactPerson: "Meera Kulkarni",
    email: "csr@example-agro.test",
    phone: "+91 98220 11223",
    amountInr: 300_000,
    message: "We would like to support blood donation work in Yavatmal.",
    status: "new",
    adminNotes: "",
    payment: null,
  },
  {
    reference: "CSR-1003",
    createdAt: "2026-12-02T10:40:00+05:30",
    companyName: "Demo Software Services Pvt Ltd",
    contactPerson: "Ananya Iyer",
    email: "ananya@demo-software.test",
    phone: "+91 99870 55331",
    amountInr: 500_000,
    message: null,
    status: "in_discussion",
    adminNotes: "Called on 4 Dec. Registration documents shared by email.",
    payment: null,
  },
  {
    reference: "CSR-1002",
    createdAt: "2026-08-22T14:00:00+05:30",
    companyName: "Example Logistics Pvt Ltd",
    contactPerson: "Sanjay Wankhede",
    email: "sanjay.w@example-logistics.test",
    phone: "+91 97640 22110",
    amountInr: 1_200_000,
    message: "For ambulance support in villages.",
    status: "received",
    adminNotes: "Receipt sent to the company.",
    payment: {
      amountInr: 1_200_000,
      receivedOn: "2026-09-18",
      bankReference: "SBINR52026091800412",
    },
  },
  {
    reference: "CSR-1001",
    createdAt: "2026-07-03T13:00:00+05:30",
    companyName: "Sample Retail Chain Ltd",
    contactPerson: "Pooja Shah",
    email: "pooja.shah@sample-retail.test",
    phone: "+91 98190 66554",
    amountInr: 50_000,
    message: null,
    status: "declined",
    adminNotes: "Company wanted its branding on patient documents.",
    payment: null,
  },
]
