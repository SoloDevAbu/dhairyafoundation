import type { BloodGroup } from "@workspace/shared/constants"

/** A donor who tapped "Yes, I Can Donate" on a request (mock until the backend exists). */
export type AcceptedDonor = {
  id: string
  name: string
  bloodGroup: BloodGroup
  distanceKm: number
  area: string
  city: string
  status: string
  phoneE164: string
}

/** The requester's own blood request and the donors who accepted it. */
export type MyBloodRequest = {
  id: string
  patientName: string
  bloodGroup: BloodGroup
  units: number
  hospital: string
  donorsAlerted: number
  /** Only donors who accepted. Unavailable donors are never listed. */
  accepted: AcceptedDonor[]
}

const AMIT: AcceptedDonor = {
  id: "donor-1",
  name: "Amit Deshmukh",
  bloodGroup: "O+",
  distanceKm: 1.4,
  area: "Civil Lines",
  city: "Yavatmal",
  status: "Heading to VNMC Hospital (~10 mins)",
  phoneE164: "+919800000001",
}

export const MOCK_BLOOD_REQUESTS: MyBloodRequest[] = [
  {
    id: "REQ-9042",
    patientName: "Raj Sharma",
    bloodGroup: "O+",
    units: 2,
    hospital: "VNMC Government Medical College",
    donorsAlerted: 18,
    accepted: [AMIT],
  },
]

export const findBloodRequest = (id?: string) =>
  MOCK_BLOOD_REQUESTS.find((r) => r.id === id)

/** Mock for a request just sent from the Blood tab: one donor has accepted. */
export const mockRequestFrom = (r: Omit<MyBloodRequest, "accepted">) => ({
  ...r,
  accepted: [
    {
      ...AMIT,
      bloodGroup: r.bloodGroup,
      status: "Heading to the hospital (~10 mins)",
    },
  ],
})
