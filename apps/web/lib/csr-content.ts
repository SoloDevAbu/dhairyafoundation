import { SITE } from "@/lib/site-content"

/**
 * CSR (Corporate Social Responsibility) page copy and formatting. The company
 * request form and its admin labels are in `csr-requests.ts`.
 */

export const CSR_LAST_REVIEWED = "2026-12-28"

/** Foundation's registered name, used on agreements and reports. */
export const CSR_LEGAL_NAME = SITE.legalName

/** CSR desk contact shown on the public page. */
export const CSR_CONTACT_EMAIL = SITE.email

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
