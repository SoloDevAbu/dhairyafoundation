import type { AccountStatus } from "@workspace/shared"

import type { Tone } from "@/lib/admin-dashboard-content"

export const USER_STATUS_META: Record<
  AccountStatus,
  { label: string; tone: Tone }
> = {
  active: { label: "Active", tone: "success" },
  suspended: { label: "Suspended", tone: "primary" },
  deactivated: { label: "Deactivated", tone: "neutral" },
}

/** `+919822055443` → `+91 98220 55443`. */
export function formatE164(phone: string | null): string {
  if (!phone) return "—"
  if (phone.startsWith("+91") && phone.length === 13) {
    return `+91 ${phone.slice(3, 8)} ${phone.slice(8)}`
  }
  return phone
}

export const formatJoined = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })
