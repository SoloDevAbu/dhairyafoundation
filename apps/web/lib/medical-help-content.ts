import {
  IconBuildingBank,
  IconFileDescription,
  IconGavel,
  IconPhoneCall,
  type TablerIcon,
} from "@tabler/icons-react"

import { MEDICAL_AID_INCOME_LIMIT } from "@workspace/shared/constants"

/**
 * Medical Help page content. Stats and FAQ answers come from the design
 * mockup: replace with real, verified figures before launch.
 */
export const AID_STATS = [
  {
    value: "1,280+",
    label: "Cases Helped",
    note: "Verified emergency surgeries & ICU treatments",
  },
  {
    value: "₹3.85 Cr",
    label: "Direct Hospital Aid Paid",
    note: "100% transferred via NEFT/UPI to hospital accounts",
  },
  {
    value: "74",
    label: "Partnered Hospitals",
    note: "Across Yavatmal, Pune, Nagpur, Bengaluru & Delhi",
  },
]

export const AID_STEPS: {
  title: string
  description: string
  icon: TablerIcon
}[] = [
  {
    title: "Apply or call",
    description:
      "Submit the online aid form or call our 24/7 helpline with hospital details.",
    icon: IconPhoneCall,
  },
  {
    title: "Documents verified",
    description:
      "Our verifier confirms the hospital bill, doctor's letter, and family income.",
    icon: IconFileDescription,
  },
  {
    title: "Committee decision",
    description:
      "Our medical aid committee reviews urgency and sanctions the support amount.",
    icon: IconGavel,
  },
  {
    title: "Paid directly to hospital",
    description:
      "Sanctioned funds are transferred directly to the hospital's bank account.",
    icon: IconBuildingBank,
  },
]

const incomeLimit = `₹${MEDICAL_AID_INCOME_LIMIT.toLocaleString("en-IN")}`

export const ELIGIBILITY = [
  "Patient admitted or scheduled for critical/urgent treatment in India",
  `Family monthly income under ${incomeLimit} or verified financial hardship`,
  "Hospital accepts direct NGO bank transfer (NEFT/UPI/cheque)",
]

export const DOCUMENTS = [
  "Hospital cost estimate or interim bill on hospital letterhead",
  "Medical reports & treating doctor's letter",
  "Aadhaar card of patient/applicant + income proof or ration card",
]

export const AID_FAQS = [
  {
    question:
      "Does Dhairya Foundation transfer money to the patient's personal account?",
    answer:
      "No. All sanctioned medical aid is paid directly to the hospital's verified bank account against the official bill or estimate.",
  },
  {
    question: "How long does verification take for critical ICU cases?",
    answer:
      "For critical and ICU cases, our team aims to verify documents with the hospital within 24–48 hours once all documents are received. Call the helpline to flag an emergency.",
  },
  {
    question: "Who can apply on behalf of a patient?",
    answer:
      "The patient or a family member, guardian or caregiver can apply. You'll need to share your relation to the patient and your contact details.",
  },
  {
    question: "Is there a limit on how much aid is given?",
    answer:
      "The committee decides the amount for each case based on urgency, the hospital estimate, family income and available funds. Partial support is common.",
  },
  {
    question: "Are patient details shared publicly?",
    answer:
      "No. Application details and documents are used only for verification and are never published without the family's written consent.",
  },
]
