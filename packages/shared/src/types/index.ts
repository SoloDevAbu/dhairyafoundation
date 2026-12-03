// Framework-agnostic shared TypeScript types and enums.
import type { BLOOD_GROUPS, URGENCY_LEVELS } from "../constants"

export type BloodGroup = (typeof BLOOD_GROUPS)[number]
export type UrgencyLevel = (typeof URGENCY_LEVELS)[number]
