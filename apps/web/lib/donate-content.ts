import {
  IconLock,
  IconReceiptTax,
  IconReportMoney,
  type TablerIcon,
} from "@tabler/icons-react"

/**
 * Donate page content.
 *
 * PLACEHOLDERS from the design: the impact figures, the 80G deduction claim and
 * the FAQ answers must be checked against the foundation's real 80G / 12A
 * registration and costs before launch. Online payment (Razorpay) is not
 * connected yet.
 */
export const DONATE_INTRO = {
  title: "Donate to Save Lives",
  description:
    "Your gift funds blood donation camps, emergency donor matching and surgery bills for families who cannot afford them. Every rupee is tracked and reported.",
}

/** What each suggested amount pays for. */
export const AMOUNT_IMPACT: Record<number, string> = {
  500: "Screens 2 donors at a camp",
  1000: "Transports 1 unit of blood",
  2500: "Runs a donor-matching drive",
  5000: "Supports 1 ICU day for a patient",
}

export const TRUST_POINTS: {
  title: string
  description: string
  icon: TablerIcon
}[] = [
  {
    title: "Secure payments",
    description: "Processed by Razorpay. We never see or store card details.",
    icon: IconLock,
  },
  {
    title: "80G tax receipt",
    description: "Get a 50% tax deduction receipt emailed to you instantly.",
    icon: IconReceiptTax,
  },
  {
    title: "Full transparency",
    description: "Audited accounts and quarterly impact reports.",
    icon: IconReportMoney,
  },
]

/** Methods Razorpay Checkout offers, shown under the pay button. */
export const PAYMENT_METHODS = [
  "UPI",
  "Credit / Debit Card",
  "Net Banking",
  "Wallets",
] as const

export const DONATE_FAQS = [
  {
    question: "Is my donation tax-deductible?",
    answer:
      "Yes. Donations are eligible for a 50% deduction under Section 80G of the Income Tax Act. Tick “I want an 80G tax receipt” and enter your PAN and address so we can issue it.",
  },
  {
    question: "Why do you need my PAN?",
    answer:
      "Indian tax rules require the donor's PAN on every 80G receipt we report to the Income Tax Department. Your PAN is used only for this.",
  },
  {
    question: "Can I donate from outside India?",
    answer:
      "Not yet. We can currently accept donations only from Indian citizens paying from Indian bank accounts or cards.",
  },
]
