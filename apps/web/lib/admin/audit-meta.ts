/**
 * Activity Logs (`audit_logs`): action names in plain words, filter groups,
 * and readable before → after values. Safe for client components.
 */
import { formatDateTime } from "./rider-meta"
import {
  intakeLabel,
  SETTING_FIELDS,
  showSetting,
  type SettingValue,
} from "./settings-meta"

export type AuditGroup = {
  value: string
  label: string
  /** `audit_logs.entity_type` values in this group. */
  entities: string[]
  /** `audit_logs.action` → what the person did. */
  actions: Record<string, string>
}

export const AUDIT_GROUPS: AuditGroup[] = [
  {
    value: "bookings",
    label: "Bookings",
    entities: ["booking"],
    actions: {
      "booking.cancelled_by_admin": "cancelled an ambulance booking",
      "booking.no_show_recorded": "recorded a no-show",
      "booking.fare_dispute_updated": "updated a fare dispute",
      "booking.manual_assigned": "assigned a driver to a booking",
      "booking.reassigned": "changed the driver of a booking",
      "payment.anomalous_capture_routed": "flagged an unusual ride payment",
    },
  },
  {
    value: "drivers",
    label: "Drivers",
    entities: [
      "rider",
      "rider_application",
      "rider_document",
      "driver_portrait",
      "ambulance_photo",
    ],
    actions: {
      "driver.application_approved": "approved a driver",
      "driver.application_rejected": "rejected a driver application",
      "rider.application_approved": "approved a driver application",
      "rider.application_rejected": "rejected an old driver application",
      "rider.document_reviewed": "reviewed a driver document",
      "driver.portrait_moderated": "reviewed a driver photo",
      "ambulance.photo_moderated": "reviewed an ambulance photo",
      "rider.status_updated": "changed a driver status",
      "rider.commission_settled_manual": "recorded a commission payment",
    },
  },
  {
    value: "users",
    label: "Users & complaints",
    entities: ["profile", "complaint", "contact_enquiry"],
    actions: {
      account_status_updated: "changed an account status",
      "complaint.status_updated": "updated a complaint",
      "contact_enquiry.status_updated": "updated a contact message",
    },
  },
  {
    value: "blood",
    label: "Blood",
    entities: ["blood_request", "blood_donor"],
    actions: {
      "blood_request.status_updated": "updated a blood request",
      "blood_request.broadcast_triggered": "alerted donors for a blood request",
      "blood_donor.updated": "updated a blood donor",
    },
  },
  {
    value: "aid",
    label: "Medical aid",
    entities: ["medical_aid_application"],
    actions: {
      "aid.verify": "started checking a medical aid case",
      "aid.verify_file": "verified a medical aid document",
      "aid.reject_file": "rejected a medical aid document",
      "aid.checklist": "updated a medical aid checklist",
      "aid.committee_review": "sent a medical aid case to the committee",
      "aid.approved": "approved a medical aid case",
      "aid.partially_approved": "approved part of a medical aid case",
      "aid.rejected": "rejected a medical aid case",
      "aid.record_hospital_payment": "recorded a payment to a hospital",
      "aid.close": "closed a medical aid case",
    },
  },
  {
    value: "community",
    label: "Volunteers, CSR & camps",
    entities: ["volunteer_applications", "csr_requests", "camps"],
    actions: {
      "volunteer_applications.update": "updated a volunteer application",
      "csr_requests.update": "updated a CSR request",
      "camps.insert": "added a camp",
      "camps.update": "updated a camp",
      "camps.delete": "deleted a camp",
    },
  },
  {
    value: "setup",
    label: "Cities, facilities & settings",
    entities: ["service_settings", "service_city", "ambulance_facility"],
    actions: {
      "service_settings.updated": "changed the service settings",
      "service_city.created": "added a service city",
      "service_city.updated": "updated a service city",
      "facility.created": "added a facility",
      "facility.updated": "updated a facility",
    },
  },
]

const ACTIONS: Record<string, string> = Object.assign(
  {},
  ...AUDIT_GROUPS.map((g) => g.actions)
)

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "facility.created" → "added a facility"; unknown actions stay readable. */
export const activityText = (action: string) =>
  ACTIONS[action] ?? action.replace(/[._]/g, " ")

export const activityTitle = (action: string) => sentence(activityText(action))

export type AuditFilter = { entities: string[] } | { action: string } | null

/** `?type=` value: a group ("bookings") or one action. */
export function parseAuditType(value: string | undefined): AuditFilter {
  if (!value) return null
  const group = AUDIT_GROUPS.find((g) => g.value === value)
  if (group) return { entities: group.entities }
  return Object.hasOwn(ACTIONS, value) ? { action: value } : null
}

/** Admin page of the changed record, when there is one. */
export function auditHref(entity: string, id: string | null): string | null {
  if (entity === "service_settings") return "/admin/settings"
  if (entity === "service_city") return "/admin/service-cities"
  if (entity === "ambulance_facility") return "/admin/facilities"
  if (entity === "complaint") return "/admin/complaints?status=all"
  if (entity === "contact_enquiry") return "/admin/enquiries"
  if (!id) return null
  if (entity === "booking") return `/admin/bookings/${id}`
  if (entity === "rider") return `/admin/riders/${id}`
  if (entity === "rider_application") return `/admin/rider-approvals/${id}`
  if (entity === "profile") return `/admin/users/${id}`
  if (entity === "blood_request") return `/admin/blood-requests/${id}`
  return null
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

function fieldLabel(key: string) {
  if (key === "intake_mode") return "Ambulance booking mode"
  return (
    SETTING_FIELDS.get(key)?.label ??
    sentence(key.replace(/_paise$/, "").replace(/_/g, " "))
  )
}

function fieldValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set"
  if (key === "intake_mode") return intakeLabel(String(value))
  const setting = SETTING_FIELDS.get(key)
  if (setting) return showSetting(setting, value as SettingValue)
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "number")
    return key.endsWith("_paise")
      ? `₹${(value / 100).toLocaleString("en-IN")}`
      : String(value)
  if (typeof value === "string") {
    if (ISO.test(value)) return formatDateTime(value)
    return /^[a-z]+(_[a-z]+)+$/.test(value) || /_?status$/.test(key)
      ? sentence(value.replace(/_/g, " "))
      : value
  }
  if (Array.isArray(value))
    return value.length ? `${value.length} items` : "None"
  return "Details saved"
}

export type AuditChange = { label: string; before: string; after: string }

/** Only the fields that really changed. */
export function auditChanges(before: unknown, after: unknown): AuditChange[] {
  const record = (v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {}
  const old = record(before)
  const next = record(after)
  return [...new Set([...Object.keys(old), ...Object.keys(next)])]
    .filter(
      (key) =>
        JSON.stringify(old[key] ?? null) !== JSON.stringify(next[key] ?? null)
    )
    .map((key) => ({
      label: fieldLabel(key),
      before: fieldValue(key, old[key]),
      after: fieldValue(key, next[key]),
    }))
}

/** The backend writes its own note for some actions; only show people's words. */
export const auditReason = (reason: string | null) =>
  reason && !/ via admin_\w+/.test(reason) ? reason : null

export type AuditRow = {
  id: string
  actor: string
  title: string
  reason: string | null
  /** ISO timestamp. */
  at: string
  href: string | null
  changes: AuditChange[]
}
