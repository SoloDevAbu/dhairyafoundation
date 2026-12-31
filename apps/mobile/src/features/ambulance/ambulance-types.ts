/** Values match `riders.vehicle_type` in docs/database-design.md. */
export const AMBULANCE_TYPES = [
  "basic_life_support",
  "advanced_life_support",
  "patient_transport",
] as const
export type AmbulanceType = (typeof AMBULANCE_TYPES)[number]

export const AMBULANCE_TYPE_LABELS: Record<AmbulanceType, string> = {
  basic_life_support: "Basic (BLS)",
  advanced_life_support: "ICU / Oxygen (ALS)",
  patient_transport: "Patient Transport",
}

export const AMBULANCE_TYPE_DESCRIPTIONS: Record<AmbulanceType, string> = {
  basic_life_support: "First aid, stretcher, trained attendant",
  advanced_life_support: "Ventilator, oxygen, cardiac monitor",
  patient_transport: "Stable patients, hospital visits",
}

/** Mock fares (₹) until the backend fare config exists. */
export const AMBULANCE_FARES: Record<
  AmbulanceType,
  { base: number; perKm: number }
> = {
  basic_life_support: { base: 500, perKm: 25 },
  advanced_life_support: { base: 1500, perKm: 40 },
  patient_transport: { base: 300, perKm: 15 },
}
