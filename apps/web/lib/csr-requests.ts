/**
 * Company CSR requests: public form rules, admin labels and row mapping.
 *
 * Simple flow: a company sends the form, the NGO calls and shares documents,
 * the company pays by NEFT/RTGS outside the system, and an admin records it.
 */

import type { Database } from "@workspace/shared"
import {
  csrRequestSchema,
  type CsrRequestInput,
} from "@workspace/shared/schemas"

import type { Tone } from "@/lib/admin-dashboard-content"

// ---------------------------------------------------------------------------
// Public form
// ---------------------------------------------------------------------------

export const CSR_MESSAGE_MAX = 2000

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

/** Whole rupees, with or without Indian-style commas. */
const AMOUNT_RE = /^\d{1,12}$/

/** Rupees typed by a person ("5,00,000"), or null when not a whole number. */
export function parseRupees(value: string): number | null {
  const digits = value.replace(/[₹,\s]/g, "")
  return AMOUNT_RE.test(digits) ? Number(digits) : null
}

const FIELD_MESSAGES: Record<CsrFormField, string> = {
  company_name: "Enter the company name.",
  contact_person: "Enter the contact person's name.",
  email: "Enter a valid work email.",
  phone: "Enter a 10-digit Indian mobile number.",
  amount: "Enter the amount in whole rupees.",
  message: `Keep the message under ${CSR_MESSAGE_MAX} characters.`,
}

/** Checks the form with the backend's own schema and returns what to send. */
export function parseCsrForm(
  data: Partial<Record<CsrFormField, string>>
): { ok: true; data: CsrRequestInput } | { ok: false; errors: CsrFormErrors } {
  const result = csrRequestSchema.safeParse({
    ...data,
    amount: parseRupees(data.amount ?? ""),
    message: data.message?.trim() || null,
  })
  if (result.success) return { ok: true, data: result.data }

  const errors: CsrFormErrors = {}
  for (const issue of result.error.issues) {
    const field = issue.path[0] as CsrFormField
    errors[field] = FIELD_MESSAGES[field]
  }
  return { ok: false, errors }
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
  amountPaise: number
  /** ISO date (yyyy-mm-dd) the money was credited. */
  receivedOn: string
  /** Bank UTR. */
  bankReference: string
}

/** UTR numbers are 12 to 22 letters or digits (NEFT 16, RTGS 22). */
export const isUtr = (value: string) => /^[A-Z0-9]{12,22}$/.test(value)

export const CSR_NOTES_MAX = 2000

export type CsrRequest = {
  id: string
  reference: string
  createdAt: string
  companyName: string
  contactPerson: string
  email: string
  phone: string
  /** Amount the company proposed in the form. */
  amountPaise: number
  message: string | null
  status: CsrRequestStatus
  adminNotes: string
  payment: CsrPayment | null
}

export const CSR_COLUMNS =
  "id, reference, created_at, company_name, contact_person, email, phone, amount_paise, message, status, admin_notes, received_amount_paise, received_on, bank_reference"

export type CsrRecord = Omit<
  Database["public"]["Tables"]["csr_requests"]["Row"],
  "handled_by" | "updated_at"
>

export function toCsrRequest(r: CsrRecord): CsrRequest {
  return {
    id: r.id,
    reference: r.reference,
    createdAt: r.created_at,
    companyName: r.company_name,
    contactPerson: r.contact_person,
    email: r.email,
    phone: r.phone,
    amountPaise: r.amount_paise,
    message: r.message,
    // A check constraint limits the column to these values.
    status: r.status as CsrRequestStatus,
    adminNotes: r.admin_notes ?? "",
    payment:
      r.received_amount_paise !== null && r.received_on && r.bank_reference
        ? {
            amountPaise: r.received_amount_paise,
            receivedOn: r.received_on,
            bankReference: r.bank_reference,
          }
        : null,
  }
}
