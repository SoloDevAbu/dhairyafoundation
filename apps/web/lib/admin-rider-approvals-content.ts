// Sample data for the admin Rider Approval workflow.
// TODO(data): load from Supabase (rider_applications, rider_documents with
// signed storage URLs) and persist document and final decisions.

import type { Tone } from "@/lib/admin-dashboard-content"

/** Applications still waiting for a final decision (all pages). */
export const TOTAL_PENDING_RIDER_APPROVALS = 12

/** One-time rider registration fee, paid via Razorpay. */
export const RIDER_REGISTRATION_FEE = 999

export type RiderDocStatus = "verified" | "reviewing" | "reupload" | "pending"

export const RIDER_DOC_STATUS_META: Record<
  RiderDocStatus,
  { label: string; tone: Tone }
> = {
  verified: { label: "Verified", tone: "success" },
  reviewing: { label: "Reviewing", tone: "warning" },
  reupload: { label: "Re-upload Asked", tone: "primary" },
  pending: { label: "Not Submitted", tone: "neutral" },
}

export type RiderApplicationDoc = {
  key: string
  label: string
  status: RiderDocStatus
  /** Uploaded file name; absent when not submitted. */
  file?: string
  /** Reason sent to the rider when a re-upload is asked. */
  reuploadReason?: string
}

export type RiderDecision = "approved" | "rejected"

export type RiderApplication = {
  id: string
  name: string
  city: string
  phone: string
  licenceNumber: string
  /** Year the driving licence is valid until. */
  licenceValidTill: number
  vehicleRegistration: string
  feePaid: boolean
  docs: RiderApplicationDoc[]
  notes: string
  decision?: RiderDecision
}

const docs = (
  registration: string,
  overrides: Partial<Record<string, Partial<RiderApplicationDoc>>> = {}
): RiderApplicationDoc[] =>
  (
    [
      {
        key: "licence",
        label: "Driving License (LMV-TR)",
        file: "DL_front_back.jpg",
      },
      {
        key: "rc",
        label: `Vehicle RC (${registration})`,
        file: "Vehicle_RC.pdf",
      },
      {
        key: "insurance",
        label: "Commercial Insurance",
        file: "Insurance_policy.pdf",
      },
      {
        key: "fitness",
        label: "Ambulance Fitness / Permit",
        file: "RTO_Permit.jpg",
      },
      { key: "aadhaar", label: "Aadhaar / Gov ID", file: "Aadhaar.jpg" },
      {
        key: "police",
        label: "Police Verification",
        file: "Police_clearance.pdf",
      },
      { key: "photo", label: "Profile Photo", file: "Profile.jpg" },
      // Paid last, once every document is uploaded.
      {
        key: "fee",
        label: `Registration Fee (₹${RIDER_REGISTRATION_FEE})`,
        file: "Razorpay_receipt.pdf",
      },
    ] as const
  ).map((d) => ({
    ...d,
    status: "verified" as RiderDocStatus,
    ...overrides[d.key],
  }))

export const RIDER_APPLICATIONS: RiderApplication[] = [
  {
    id: "RID-412",
    name: "Ramesh Shinde",
    city: "Yavatmal",
    phone: "+91 94230 99814",
    licenceNumber: "MH29-20190041289",
    licenceValidTill: 2032,
    vehicleRegistration: "MH-29-CD-4410",
    feePaid: true,
    docs: docs("MH-29-CD-4410", {
      fitness: { status: "reviewing", file: "RTO_Yavatmal_Permit_2026.jpg" },
    }),
    notes: "",
  },
  {
    id: "RID-511",
    name: "Nitin Gavhane",
    city: "Wardha",
    phone: "+91 98903 44127",
    licenceNumber: "MH32-20170023714",
    licenceValidTill: 2030,
    vehicleRegistration: "MH-32-AF-2291",
    // Police verification is still missing, so the fee is not paid yet.
    feePaid: false,
    docs: docs("MH-32-AF-2291", {
      fee: { status: "pending", file: undefined },
      insurance: { status: "reviewing" },
      fitness: { status: "reviewing", file: "RTO_Wardha_Fitness.pdf" },
      police: { status: "pending", file: undefined },
    }),
    notes: "",
  },
]

export const verifiedCount = (app: RiderApplication) =>
  app.docs.filter((d) => d.status === "verified").length
