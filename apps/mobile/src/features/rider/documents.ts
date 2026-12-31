import {
  Ambulance,
  BadgeCheck,
  CarFront,
  FileText,
  IdCard,
  type LucideIcon,
  ShieldCheck,
  UserRound,
} from "lucide-react-native"

import type { KycType } from "@/services/driver-application"

/** One file the driver uploads: a private document or a photo users see. */
export type UploadItem = {
  title: string
  hint: string
  Icon: LucideIcon
  /** PDF allowed (photos must be an image). */
  allowPdf: boolean
}

/**
 * The five private documents the NGO checks before approving a driver
 * (`REQUIRED_DRIVER_KYC_DOCUMENT_TYPES`).
 */
export const REQUIRED_DOCUMENTS: (UploadItem & { type: KycType })[] = [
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
]

/** Shown to users on the driver's card, once approved. */
export const PORTRAIT: UploadItem = {
  title: "Your Photo",
  hint: "Clear photo of your face. Users see it when you accept their request.",
  Icon: BadgeCheck,
  allowPdf: false,
}

export const AMBULANCE_PHOTO: UploadItem = {
  title: "Ambulance Photo",
  hint: "The whole vehicle from the side, with the number plate readable.",
  Icon: Ambulance,
  allowPdf: false,
}

/** "13 Dec, 4:30 PM" */
export const formatWhen = (ts?: number | null) => {
  if (!ts) return ""
  const d = new Date(ts)
  const month = d.toLocaleString("en-IN", { month: "short" })
  const h = d.getHours()
  const min = String(d.getMinutes()).padStart(2, "0")
  return `${d.getDate()} ${month}, ${h % 12 || 12}:${min} ${h < 12 ? "AM" : "PM"}`
}
