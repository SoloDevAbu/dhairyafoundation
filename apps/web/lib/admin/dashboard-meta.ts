/** Small pure helpers for the operations dashboard. */

export type ActivityRow = {
  id: string
  actor: string
  text: string
  /** ISO timestamp. */
  at: string
}

const ACTIVITY: Record<string, string> = {
  account_status_updated: "changed an account status",
  "ambulance.photo_moderated": "reviewed an ambulance photo",
  "blood_donor.updated": "updated a blood donor",
  "blood_request.status_updated": "updated a blood request",
  "booking.cancelled_by_admin": "cancelled an ambulance booking",
  "booking.fare_dispute_updated": "updated a fare dispute",
  "booking.no_show_recorded": "recorded a no-show",
  "complaint.status_updated": "updated a complaint",
  "contact_enquiry.status_updated": "updated a contact message",
  "driver.application_approved": "approved a driver",
  "driver.application_rejected": "rejected a driver application",
  "driver.portrait_moderated": "reviewed a driver photo",
  "facility.created": "added a facility",
  "facility.updated": "updated a facility",
  "rider.commission_settled_manual": "recorded a commission payment",
  "rider.document_reviewed": "reviewed a driver document",
  "rider.status_updated": "changed a driver status",
  "service_city.created": "added a service city",
  "service_city.updated": "updated a service city",
  "service_settings.updated": "changed the service settings",
}

/** "facility.created" → "added a facility"; unknown actions stay readable. */
export const activityText = (action: string) =>
  ACTIVITY[action] ?? action.replace(/[._]/g, " ")

/** ISO instant of the first day of this month, 00:00 in India. */
export function istMonthStart(now: Date): string {
  const [year, month] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  })
    .format(now)
    .split("-")
  return `${year}-${month}-01T00:00:00+05:30`
}
