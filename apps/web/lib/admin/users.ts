import "server-only"

import type {
  AccountStatus,
  RiderApprovalStatus,
  UserRole,
} from "@workspace/shared"

import { resolveAvatarUrl } from "@/lib/profile/avatar"
import { createClient } from "@/lib/supabase/server"

/** One row of the admin Registered Users list. */
export type AdminUserRow = {
  id: string
  name: string
  email: string | null
  /** E.164, e.g. `+919822055443`. */
  phone: string | null
  role: UserRole
  status: AccountStatus
  statusReason: string | null
  /** ISO timestamp. */
  createdAt: string
  isRider: boolean
}

export type UsersPage = {
  rows: AdminUserRow[]
  total: number
  page: number
  pageSize: number
}

/** `docs/api-contracts.md` §4: default 20, max 100. */
export const USERS_PAGE_SIZE = 20

/**
 * Removes characters that would break a PostgREST `or=(…)` filter or act as
 * wildcards, and caps the length.
 */
export function cleanSearch(query: string): string {
  return query
    .replace(/[,()*%\\"']/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
}

/**
 * Admin-only list of profiles (RLS lets admins read every row). Server-side
 * search on name, email and phone, newest first.
 */
export async function listUsers(options: {
  query?: string
  page?: number
  /** Only users with this account status. */
  status?: AccountStatus
}): Promise<UsersPage | { error: true }> {
  const page = Math.max(1, Math.floor(options.page ?? 1))
  const from = (page - 1) * USERS_PAGE_SIZE
  const to = from + USERS_PAGE_SIZE - 1

  const supabase = await createClient()
  let request = supabase
    .from("profiles")
    .select(
      "id, full_name, email, phone, role, account_status, status_reason, created_at, riders!riders_user_id_fkey(id)",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to)

  if (options.status) request = request.eq("account_status", options.status)

  const search = cleanSearch(options.query ?? "")
  if (search) {
    const digits = search.replace(/\D/g, "")
    const filters = [`full_name.ilike.%${search}%`, `email.ilike.%${search}%`]
    if (digits.length >= 3) filters.push(`phone.ilike.%${digits}%`)
    request = request.or(filters.join(","))
  }

  const { data, error, count } = await request
  if (error) return { error: true }

  const rows: AdminUserRow[] = (data ?? []).map((row) => ({
    id: row.id,
    name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.account_status,
    statusReason: row.status_reason,
    createdAt: row.created_at,
    isRider: Array.isArray(row.riders)
      ? row.riders.length > 0
      : Boolean(row.riders),
  }))

  return { rows, total: count ?? rows.length, page, pageSize: USERS_PAGE_SIZE }
}

export type UserStatusCounts = Record<AccountStatus | "all", number>

/**
 * How many accounts there are in each status, for the filter tabs. Head-only
 * count queries: no rows are sent back. Null when a count fails.
 */
export async function countUsersByStatus(): Promise<UserStatusCounts | null> {
  const supabase = await createClient()
  const count = (status?: AccountStatus) => {
    let request = supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
    if (status) request = request.eq("account_status", status)
    return request
  }

  const [all, active, suspended, deactivated] = await Promise.all([
    count(),
    count("active"),
    count("suspended"),
    count("deactivated"),
  ])
  if (all.error || active.error || suspended.error || deactivated.error) {
    return null
  }
  return {
    all: all.count ?? 0,
    active: active.count ?? 0,
    suspended: suspended.count ?? 0,
    deactivated: deactivated.count ?? 0,
  }
}

/** Everything the admin user details page shows. */
export type AdminUserDetail = AdminUserRow & {
  /** Signed URL of the profile photo, if the admin may read it. */
  avatarUrl: string | null
  /** ISO timestamp of the last profile change. */
  updatedAt: string
  bloodAlerts: boolean
  rider: {
    approvalStatus: RiderApprovalStatus
    vehicleNumber: string | null
    vehicleType: string | null
    vehicleModel: string | null
    isOnline: boolean
    /** ISO timestamp. */
    since: string
  } | null
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * One user for the admin details page. `null` when the id is not a user
 * (or not a valid id at all), so the page can show "not found".
 */
export async function getUserDetail(
  id: string
): Promise<AdminUserDetail | null | { error: true }> {
  if (!UUID_RE.test(id)) return null

  const supabase = await createClient()
  const { data: row, error } = await supabase
    .from("profiles")
    .select(
      "id, full_name, email, phone, role, account_status, status_reason, created_at, updated_at, avatar_url, blood_alert_opt_in"
    )
    .eq("id", id)
    .maybeSingle()
  if (error) return { error: true }
  if (!row) return null

  const [{ data: rider }, avatarUrl] = await Promise.all([
    supabase
      .from("riders")
      .select(
        "approval_status, vehicle_number, vehicle_type, vehicle_model, is_online, created_at"
      )
      .eq("user_id", id)
      .maybeSingle(),
    resolveAvatarUrl(row.avatar_url),
  ])

  return {
    id: row.id,
    name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.account_status,
    statusReason: row.status_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isRider: Boolean(rider),
    avatarUrl,
    bloodAlerts: row.blood_alert_opt_in,
    rider: rider
      ? {
          approvalStatus: rider.approval_status,
          vehicleNumber: rider.vehicle_number,
          vehicleType: rider.vehicle_type,
          vehicleModel: rider.vehicle_model,
          isOnline: rider.is_online,
          since: rider.created_at,
        }
      : null,
  }
}
