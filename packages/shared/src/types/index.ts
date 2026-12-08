// Framework-agnostic shared TypeScript types and enums.
import type { URGENCY_LEVELS } from "../constants"

export type { BloodGroup } from "../constants/domain"

export type UrgencyLevel = (typeof URGENCY_LEVELS)[number]

export * from "./api"
export type {
  Database,
  Enums,
  Json,
  Tables,
  TablesInsert,
  TablesUpdate,
} from "./database.types"
