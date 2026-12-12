import type { BloodGroup } from "@workspace/shared/constants"

/** A nearby blood request sent to matching donors by SMS (mock until the backend exists). */
export type DonorAlert = {
  id: string
  patientName: string
  bloodGroup: BloodGroup
  units: number
  urgencyLabel: string
  hospital: string
  area: string
  city: string
  distanceKm: number
  donorsAlerted: number
  sentAgo: string
  contactPhoneE164: string
  /** Hospital location, for directions. */
  lat: number
  lng: number
}

export const MOCK_DONOR_ALERTS: DonorAlert[] = [
  {
    id: "REQ-9042",
    patientName: "Raj Sharma",
    bloodGroup: "O+",
    units: 2,
    urgencyLabel: "Critical (Within 2 hrs)",
    hospital: "VNMC Government Medical College",
    area: "Civil Lines",
    city: "Yavatmal",
    distanceKm: 1.4,
    donorsAlerted: 18,
    sentAgo: "Just now",
    contactPhoneE164: "+919800000000",
    lat: 20.3888,
    lng: 78.1204,
  },
]

export const findDonorAlert = (id?: string) =>
  MOCK_DONOR_ALERTS.find((a) => a.id === id)
