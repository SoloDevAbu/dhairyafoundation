import type { RiderDocumentType } from "@workspace/shared/constants"
import {
  BadgeCheck,
  CarFront,
  FileText,
  IdCard,
  type LucideIcon,
  ShieldCheck,
  UserRound,
} from "lucide-react-native"

/**
 * Documents a driver must upload before an admin can approve them.
 * Types match `rider_document_type` in the database (`RIDER_DOCUMENT_TYPES`).
 * All six are mandatory to run an ambulance (licence, ID, RC, insurance, RTO permit, photo).
 */
export type RequiredDocument = {
  type: RiderDocumentType
  title: string
  hint: string
  Icon: LucideIcon
  /** PDF allowed (the profile photo must be an image). */
  allowPdf: boolean
}

export const REQUIRED_DOCUMENTS: RequiredDocument[] = [
  {
    type: "driving_license",
    title: "Driving Licence",
    hint: "Valid licence with transport (commercial) endorsement. Front and back.",
    Icon: IdCard,
    allowPdf: true,
  },
  {
    type: "aadhaar_or_id",
    title: "Aadhaar / Government ID",
    hint: "Aadhaar, Voter ID or PAN card with your photo and name.",
    Icon: UserRound,
    allowPdf: true,
  },
  {
    type: "vehicle_rc",
    title: "Vehicle RC",
    hint: "Registration certificate of the ambulance you will drive.",
    Icon: CarFront,
    allowPdf: true,
  },
  {
    type: "vehicle_insurance",
    title: "Vehicle Insurance",
    hint: "Current commercial insurance policy for the ambulance.",
    Icon: ShieldCheck,
    allowPdf: true,
  },
  {
    type: "ambulance_permit",
    title: "Ambulance Permit",
    hint: "RTO permit / fitness certificate allowing the vehicle to run as an ambulance.",
    Icon: FileText,
    allowPdf: true,
  },
  {
    type: "profile_photo",
    title: "Profile Photo",
    hint: "Clear photo of your face. Patients see it when you accept their ride.",
    Icon: BadgeCheck,
    allowPdf: false,
  },
]

export const documentTitle = (type: RiderDocumentType) =>
  REQUIRED_DOCUMENTS.find((d) => d.type === type)?.title ?? type

/** "1.4 MB" / "320 KB" */
export const formatBytes = (bytes?: number) => {
  if (!bytes) return ""
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** "13 Dec, 4:30 PM" */
export const formatWhen = (ts?: number) => {
  if (!ts) return ""
  const d = new Date(ts)
  const month = d.toLocaleString("en-IN", { month: "short" })
  const h = d.getHours()
  const min = String(d.getMinutes()).padStart(2, "0")
  return `${d.getDate()} ${month}, ${h % 12 || 12}:${min} ${h < 12 ? "AM" : "PM"}`
}
