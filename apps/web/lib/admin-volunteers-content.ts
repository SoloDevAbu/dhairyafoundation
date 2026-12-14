// Sample data for the admin Volunteer Applications queue.
// TODO(data): load from Supabase (volunteer_applications), persist decisions
// through an admin RPC, and email certificates from an Edge Function.

import type { Tone } from "@/lib/admin-dashboard-content"
import type {
  VolunteerAvailability,
  VolunteerInterest,
} from "@/lib/volunteer-content"

export const VOLUNTEER_STATUSES = ["pending", "approved", "rejected"] as const

export type VolunteerStatus = (typeof VOLUNTEER_STATUSES)[number]

export const VOLUNTEER_STATUS_META: Record<
  VolunteerStatus,
  { label: string; tone: Tone }
> = {
  pending: { label: "Pending", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "primary" },
}

export type VolunteerApplication = {
  id: string
  name: string
  email: string
  phone: string
  dateOfBirth: string
  city: string
  occupation: string
  interests: VolunteerInterest[]
  availability: VolunteerAvailability
  motivation: string
  appliedOn: string
  status: VolunteerStatus
  /** Set when the certificate email was sent (ISO date). */
  certificateSentOn: string | null
  certificateNo: string | null
  notes: string
}

export const VOLUNTEER_APPLICATIONS: VolunteerApplication[] = [
  {
    id: "VOL-1042",
    name: "Sneha Patil",
    email: "sneha.patil@example.com",
    phone: "+91 98201 44120",
    dateOfBirth: "2001-03-14",
    city: "Andheri, Mumbai",
    occupation: "Nursing student",
    interests: ["blood_camps", "medical_aid"],
    availability: "weekends",
    motivation:
      "I am a nursing student and want to help at blood camps and with patients who need support during hospital visits.",
    appliedOn: "2026-12-12",
    status: "pending",
    certificateSentOn: null,
    certificateNo: null,
    notes: "",
  },
  {
    id: "VOL-1041",
    name: "Aditya Kulkarni",
    email: "aditya.k@example.com",
    phone: "+91 99675 20031",
    dateOfBirth: "1996-08-02",
    city: "Thane",
    occupation: "Software engineer",
    interests: ["social_media", "fundraising"],
    availability: "events_only",
    motivation:
      "I can help design posters and run social media for donation drives on weekends and during big events.",
    appliedOn: "2026-12-11",
    status: "pending",
    certificateSentOn: null,
    certificateNo: null,
    notes: "",
  },
  {
    id: "VOL-1040",
    name: "Farhan Shaikh",
    email: "farhan.shaikh@example.com",
    phone: "+91 90040 87125",
    dateOfBirth: "1999-11-23",
    city: "Kurla, Mumbai",
    occupation: "Paramedic trainee",
    interests: ["ambulance_support", "awareness"],
    availability: "both",
    motivation:
      "I have first-aid training and want to support the ambulance team and run road-safety awareness sessions.",
    appliedOn: "2026-12-09",
    status: "approved",
    certificateSentOn: "2026-12-10",
    certificateNo: "DF-VOL-2026-0187",
    notes: "Called on 10 Dec. Very keen, available at night too.",
  },
  {
    id: "VOL-1039",
    name: "Priya Deshmukh",
    email: "priya.d@example.com",
    phone: "+91 97690 11208",
    dateOfBirth: "1988-05-30",
    city: "Dadar, Mumbai",
    occupation: "Teacher",
    interests: ["awareness", "office_support"],
    availability: "weekdays",
    motivation:
      "I would like to conduct blood donation awareness sessions in schools and help with records after camps.",
    appliedOn: "2026-12-07",
    status: "approved",
    certificateSentOn: null,
    certificateNo: null,
    notes: "",
  },
  {
    id: "VOL-1038",
    name: "Rohit Jadhav",
    email: "rohit.jadhav@example.com",
    phone: "+91 88791 55402",
    dateOfBirth: "2003-01-19",
    city: "Navi Mumbai",
    occupation: "College student",
    interests: ["blood_camps"],
    availability: "weekends",
    motivation: "Want to help at camps near my college.",
    appliedOn: "2026-12-05",
    status: "rejected",
    certificateSentOn: null,
    certificateNo: null,
    notes: "Duplicate of VOL-1012 (already an active volunteer).",
  },
]
