import type { ErrorCode } from "@workspace/shared"

/**
 * The only text users ever see for a backend error. Typed as
 * `Record<ErrorCode, string>`: adding a code to `@workspace/shared` without a
 * message here is a compile error.
 */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: "Please check the highlighted details and try again.",
  INVALID_JSON: "Something went wrong sending your request. Please try again.",
  OUT_OF_SERVICE_AREA: "This location is outside our service area.",
  INVALID_STATE_TRANSITION:
    "This action is no longer possible. Please refresh to see the latest status.",
  AUTH_REQUIRED: "Please sign in to continue.",
  FORBIDDEN: "You do not have permission to do this.",
  ACCOUNT_SUSPENDED:
    "Your account is not active. Please contact our helpline for help.",
  RIDER_NOT_APPROVED: "This rider has not been approved yet.",
  COMMISSION_DUES_LIMIT_REACHED:
    "Pending commission dues must be settled before taking more rides.",
  TURNSTILE_FAILED:
    "We could not verify you are human. Please refresh and try again.",
  WEBHOOK_SIGNATURE_INVALID:
    "Something went wrong. Please try again, or call our helpline.",
  NOT_FOUND: "We could not find what you were looking for.",
  CONFLICT:
    "This was already done or changed by someone else. Please refresh and try again.",
  ACTIVE_BOOKING_EXISTS: "There is already an active ambulance booking.",
  BOOKING_ALREADY_ASSIGNED: "Another rider has already taken this booking.",
  OFFER_EXPIRED: "This ride offer has expired.",
  RIDER_ALREADY_BUSY: "This rider is already on another ride.",
  RIDER_LOCATION_STALE:
    "The rider's location is out of date. Ask them to open the app.",
  IDEMPOTENCY_CONFLICT:
    "Your details changed while sending. Please submit the form again.",
  RATE_LIMIT_EXCEEDED: "Too many attempts. Please wait a minute and try again.",
  RATE_LIMITED: "Too many attempts. Please wait a minute and try again.",
  UNSUPPORTED_PICKUP: "We do not serve this pickup location yet.",
  AMBIGUOUS_CITY:
    "We could not tell which city this pickup is in. Please choose a more exact location.",
  INVALID_SCHEDULE: "Please choose a valid pickup date and time.",
  INVALID_RATE: "Please check the rate and try again.",
  DRIVER_INELIGIBLE: "This driver cannot take bookings right now.",
  INTAKE_PAUSED:
    "New ambulance bookings are paused right now. Please call our helpline.",
  CLIENT_UPGRADE_REQUIRED:
    "Please update the app or refresh the page to continue.",
  REQUEST_ALREADY_OPEN: "There is already an open ambulance request.",
  REQUEST_CLOSED: "This ambulance request is already closed.",
  RESPONSE_UNAVAILABLE:
    "This driver's response is no longer available. Please choose another.",
  RATE_CHANGED: "The rate has changed. Please review the new rate.",
  SLOT_UNAVAILABLE:
    "This time is no longer available. Please choose another time.",
  SCHEDULE_CONFLICT:
    "This time clashes with another booking. Please choose another time.",
  STALE_REVISION:
    "These details have changed. Please refresh to see the latest.",
  REQUEST_EXPIRED: "This ambulance request has expired. Please try again.",
  EXTERNAL_PROVIDER_ERROR:
    "We could not reach our servers. Check your connection and try again.",
  INTERNAL_ERROR:
    "Something went wrong. Please try again, or call our helpline.",
}

/** Friendly message for an error code (unknown codes get the generic one). */
export function getErrorMessage(code: ErrorCode | string): string {
  return ERROR_MESSAGES[code as ErrorCode] ?? ERROR_MESSAGES.INTERNAL_ERROR
}
