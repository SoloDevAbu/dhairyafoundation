import "server-only"

import {
  driverV2EligibilitySchema,
  riderEligibilityStatusSchema,
  type AccountStatus,
  type AmbulanceCategory,
  type DocumentVerificationStatus,
  type DriverV2Eligibility,
  type RiderApprovalStatus,
  type RiderDocumentType,
  type RiderEligibilityStatus,
} from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

import type { RiderDocument } from "./rider-meta"
import { cleanSearch } from "./users"

/** Rider lists show this many rows per page. */
export const RIDERS_PAGE_SIZE = 20

/** Signed document links last 5 minutes (W03 §6). */
const DOCUMENT_URL_SECONDS = 5 * 60
const DOCUMENT_BUCKET = "rider-documents"

type Supabase = Awaited<ReturnType<typeof createClient>>

export type Paged<T> = {
  rows: T[]
  total: number
  page: number
  pageSize: number
}

type Failed = { error: true }

/** Statuses an application can be filtered by; "all" shows every one. */
export const APPLICATION_FILTERS = [
  "pending",
  "approved",
  "rejected",
  "all",
] as const
export type ApplicationFilter = (typeof APPLICATION_FILTERS)[number]

export const RIDER_FILTERS = [
  "all",
  "approved",
  "pending",
  "suspended",
  "rejected",
  "online",
] as const
export type RiderFilter = (typeof RIDER_FILTERS)[number]

const pageRange = (page: number) => {
  const safe = Math.max(1, Math.floor(page) || 1)
  const from = (safe - 1) * RIDERS_PAGE_SIZE
  return { page: safe, from, to: from + RIDERS_PAGE_SIZE - 1 }
}

/** PostgREST may return a to-one embed as an object or a one-item array. */
function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

// ---------------------------------------------------------------------------
// Rider applications
// ---------------------------------------------------------------------------

export type RiderApplicationRow = {
  id: string
  name: string
  phone: string
  email: string | null
  cityArea: string
  vehicleType: string
  vehicleNumber: string
  /** `mobile_app` or `public_web`. */
  source: string
  status: RiderApprovalStatus
  /** The applicant has an account (needed to approve). */
  userId: string | null
  /** ISO timestamps. */
  createdAt: string
  reviewedAt: string | null
}

export type RiderApplicationDetail = RiderApplicationRow & {
  /** Structured V2 application, reviewed item by item. */
  isV2: boolean
  licenseNumber: string
  experienceYears: number | null
  notes: string | null
  rejectionReason: string | null
  reviewedBy: string | null
  /** Account status of the linked user, if any. */
  accountStatus: AccountStatus | null
  rider: {
    id: string
    approvalStatus: RiderApprovalStatus
    vehicleModel: string | null
    emergencyContactPhone: string | null
  } | null
  documents: RiderDocument[]
}

const APPLICATION_COLUMNS =
  "id, full_name, phone, email, city_area, vehicle_type, vehicle_number, source, status, user_id, created_at, reviewed_at"

type ApplicationRecord = {
  id: string
  full_name: string
  phone: string
  email: string | null
  city_area: string
  vehicle_type: string
  vehicle_number: string
  source: string
  status: RiderApprovalStatus
  user_id: string | null
  created_at: string
  reviewed_at: string | null
}

const toApplicationRow = (r: ApplicationRecord): RiderApplicationRow => ({
  id: r.id,
  name: r.full_name,
  phone: r.phone,
  email: r.email,
  cityArea: r.city_area,
  vehicleType: r.vehicle_type,
  vehicleNumber: r.vehicle_number,
  source: r.source,
  status: r.status,
  userId: r.user_id,
  createdAt: r.created_at,
  reviewedAt: r.reviewed_at,
})

/**
 * Rider applications for the admin queue. Pending ones come oldest first
 * (first come, first served); decided ones newest first.
 */
export async function listRiderApplications(options: {
  filter: ApplicationFilter
  query?: string
  page?: number
}): Promise<Paged<RiderApplicationRow> | Failed> {
  const { page, from, to } = pageRange(options.page ?? 1)
  const supabase = await createClient()

  let request = supabase
    .from("rider_applications")
    .select(APPLICATION_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: options.filter === "pending" })
    .range(from, to)
  if (options.filter !== "all") request = request.eq("status", options.filter)

  const search = cleanSearch(options.query ?? "")
  if (search) {
    const digits = search.replace(/\D/g, "")
    const filters = [
      `full_name.ilike.%${search}%`,
      `vehicle_number.ilike.%${search}%`,
      `city_area.ilike.%${search}%`,
    ]
    if (digits.length >= 3) filters.push(`phone.ilike.%${digits}%`)
    request = request.or(filters.join(","))
  }

  const { data, error, count } = await request
  if (error) return { error: true }
  const rows = (data ?? []).map(toApplicationRow)
  return { rows, total: count ?? rows.length, page, pageSize: RIDERS_PAGE_SIZE }
}

export type ApplicationCounts = Record<ApplicationFilter, number>

/** Number of applications per status, for the filter tabs. */
export async function countApplications(): Promise<ApplicationCounts | null> {
  const supabase = await createClient()
  const count = (status?: RiderApprovalStatus) => {
    let request = supabase
      .from("rider_applications")
      .select("id", { count: "exact", head: true })
    if (status) request = request.eq("status", status)
    return request
  }
  const [all, pending, approved, rejected] = await Promise.all([
    count(),
    count("pending"),
    count("approved"),
    count("rejected"),
  ])
  if (all.error || pending.error || approved.error || rejected.error) {
    return null
  }
  return {
    all: all.count ?? 0,
    pending: pending.count ?? 0,
    approved: approved.count ?? 0,
    rejected: rejected.count ?? 0,
  }
}

/** Pending applications, for the sidebar badge. Null when the count fails. */
export async function countPendingApplications(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("rider_applications")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
  return error ? null : (count ?? 0)
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** One application with its rider row and documents. Null when not found. */
export async function getRiderApplication(
  id: string
): Promise<RiderApplicationDetail | null | Failed> {
  if (!UUID_RE.test(id)) return null
  const supabase = await createClient()

  const { data: app, error } = await supabase
    .from("rider_applications")
    .select(
      `${APPLICATION_COLUMNS}, is_v2, driving_license_number, experience_years, notes, rejection_reason, reviewer:profiles!rider_applications_reviewed_by_fkey(full_name)`
    )
    .eq("id", id)
    .maybeSingle()
  if (error) return { error: true }
  if (!app) return null

  // A user has one rider row; it points at their latest application.
  const riderRequest = supabase
    .from("riders")
    .select("id, approval_status, vehicle_model, emergency_contact_phone")
  const [{ data: rider }, { data: profile }] = await Promise.all([
    app.user_id
      ? riderRequest.eq("user_id", app.user_id).maybeSingle()
      : riderRequest.eq("application_id", app.id).maybeSingle(),
    app.user_id
      ? supabase
          .from("profiles")
          .select("account_status")
          .eq("id", app.user_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const documents = rider ? await loadDocuments(supabase, rider.id) : []

  return {
    ...toApplicationRow(app),
    isV2: app.is_v2,
    licenseNumber: app.driving_license_number,
    experienceYears: app.experience_years,
    notes: app.notes,
    rejectionReason: app.rejection_reason,
    reviewedBy: one(app.reviewer)?.full_name ?? null,
    accountStatus: profile?.account_status ?? null,
    rider: rider
      ? {
          id: rider.id,
          approvalStatus: rider.approval_status,
          vehicleModel: rider.vehicle_model,
          emergencyContactPhone: rider.emergency_contact_phone,
        }
      : null,
    documents,
  }
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

/**
 * A rider's KYC documents with 5-minute signed links, made on the server.
 * The bucket stays private; links are never stored.
 */
async function loadDocuments(
  supabase: Supabase,
  riderId: string
): Promise<RiderDocument[]> {
  const { data, error } = await supabase
    .from("rider_documents")
    .select(
      "id, document_type, verification_status, mime_type, file_size_bytes, rejection_reason, created_at, storage_path"
    )
    .eq("rider_id", riderId)
    .order("created_at", { ascending: false })
  if (error || !data || data.length === 0) return []

  const { data: signed } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .createSignedUrls(
      data.map((d) => d.storage_path),
      DOCUMENT_URL_SECONDS
    )
  const urlFor = new Map(
    (signed ?? [])
      .filter((s) => s.path && s.signedUrl && !s.error)
      .map((s) => [s.path!, s.signedUrl])
  )

  return data.map((d) => ({
    id: d.id,
    type: d.document_type as RiderDocumentType,
    status: d.verification_status as DocumentVerificationStatus,
    mimeType: d.mime_type,
    sizeBytes: d.file_size_bytes,
    rejectionReason: d.rejection_reason,
    uploadedAt: d.created_at,
    url: urlFor.get(d.storage_path) ?? null,
  }))
}

// ---------------------------------------------------------------------------
// Riders
// ---------------------------------------------------------------------------

export type RiderRow = {
  id: string
  userId: string
  name: string
  phone: string | null
  /** Null for V2 drivers, whose vehicles are in the ambulances table. */
  vehicleType: string | null
  vehicleNumber: string | null
  approvalStatus: RiderApprovalStatus
  /** Primary V2 ambulance, or null for legacy riders. */
  ambulance: {
    registrationNumber: string
    model: string
    category: AmbulanceCategory
  } | null
  /** Service city names the driver is a member of. */
  cities: string[]
  /** Driver has switched V2 requests on. */
  requestsEnabled: boolean
  ratePaisePerKm: number | null
  isOnline: boolean
  isDuesBlocked: boolean
  unpaidCashRides: number
  commissionDuePaise: number
  /** ISO timestamp of the last location update, if any. */
  lastLocationAt: string | null
  createdAt: string
}

export type RiderDetail = RiderRow & {
  email: string | null
  accountStatus: AccountStatus | null
  avatarPath: string | null
  vehicleModel: string | null
  licenseNumber: string | null
  emergencyContactPhone: string | null
  suspensionReason: string | null
  approvedAt: string | null
  lastOnlineAt: string | null
  onlineEarningsPayablePaise: number
  lastCommissionSettledAt: string | null
  cityArea: string | null
  experienceYears: number | null
  applicationId: string | null
  documents: RiderDocument[]
  /** Null when the eligibility check could not be loaded. */
  eligibility: RiderEligibilityStatus | null
  /** V2 request eligibility; null for legacy riders or when it failed. */
  v2Eligibility: DriverV2Eligibility | null
}

const RIDER_COLUMNS =
  "id, user_id, vehicle_type, vehicle_number, approval_status, is_online, is_dues_blocked, unpaid_cash_rides_count, commission_due_paise, requests_enabled, rate_paise_per_km, created_at, ambulances(registration_number, model, category, is_primary), cities:driver_service_locations(is_active, city:service_cities(label)), profile:profiles!riders_user_id_fkey(full_name, phone), location:rider_locations(updated_at)"

type RiderRecord = {
  id: string
  user_id: string
  vehicle_type: string | null
  vehicle_number: string | null
  approval_status: RiderApprovalStatus
  is_online: boolean
  is_dues_blocked: boolean
  unpaid_cash_rides_count: number
  commission_due_paise: number
  requests_enabled: boolean
  rate_paise_per_km: number | null
  ambulances: {
    registration_number: string
    model: string
    category: AmbulanceCategory
    is_primary: boolean
  }[]
  cities: { is_active: boolean; city: { label: string } | null }[]
  created_at: string
  profile:
    | { full_name: string; phone: string | null }
    | { full_name: string; phone: string | null }[]
    | null
  location: { updated_at: string } | { updated_at: string }[] | null
}

const toRiderRow = (r: RiderRecord): RiderRow => {
  const profile = one(r.profile)
  const ambulance = r.ambulances.find((a) => a.is_primary)
  return {
    id: r.id,
    userId: r.user_id,
    name: profile?.full_name || "Unnamed rider",
    phone: profile?.phone ?? null,
    vehicleType: r.vehicle_type,
    vehicleNumber: r.vehicle_number,
    approvalStatus: r.approval_status,
    ambulance: ambulance
      ? {
          registrationNumber: ambulance.registration_number,
          model: ambulance.model,
          category: ambulance.category,
        }
      : null,
    cities: r.cities
      .filter((c) => c.is_active && c.city)
      .map((c) => c.city!.label),
    requestsEnabled: r.requests_enabled,
    ratePaisePerKm: r.rate_paise_per_km,
    isOnline: r.is_online,
    isDuesBlocked: r.is_dues_blocked,
    unpaidCashRides: r.unpaid_cash_rides_count,
    commissionDuePaise: r.commission_due_paise,
    lastLocationAt: one(r.location)?.updated_at ?? null,
    createdAt: r.created_at,
  }
}

/** Riders for the admin directory, newest first, with search and filter. */
export async function listRiders(options: {
  filter: RiderFilter
  query?: string
  page?: number
}): Promise<Paged<RiderRow> | Failed> {
  const { page, from, to } = pageRange(options.page ?? 1)
  const supabase = await createClient()

  let request = supabase
    .from("riders")
    .select(RIDER_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to)

  if (options.filter === "online") request = request.eq("is_online", true)
  else if (options.filter !== "all") {
    request = request.eq("approval_status", options.filter)
  }

  const search = cleanSearch(options.query ?? "")
  if (search) {
    // Name and phone live on `profiles`: find matching users first.
    const digits = search.replace(/\D/g, "")
    const profileFilters = [`full_name.ilike.%${search}%`]
    if (digits.length >= 3) profileFilters.push(`phone.ilike.%${digits}%`)
    const { data: people, error: peopleError } = await supabase
      .from("profiles")
      .select("id")
      .or(profileFilters.join(","))
      .limit(200)
    if (peopleError) return { error: true }

    const filters = [`vehicle_number.ilike.%${search}%`]
    const ids = (people ?? []).map((p) => p.id)
    if (ids.length > 0) filters.push(`user_id.in.(${ids.join(",")})`)
    request = request.or(filters.join(","))
  }

  const { data, error, count } = await request
  if (error) return { error: true }
  const rows = (data ?? []).map((r) => toRiderRow(r as RiderRecord))
  return { rows, total: count ?? rows.length, page, pageSize: RIDERS_PAGE_SIZE }
}

export type RiderCounts = Record<RiderFilter, number>

/** Riders per approval status, plus how many are online. */
export async function countRiders(): Promise<RiderCounts | null> {
  const supabase = await createClient()
  const head = () =>
    supabase.from("riders").select("id", { count: "exact", head: true })
  const results = await Promise.all([
    head(),
    head().eq("approval_status", "approved"),
    head().eq("approval_status", "pending"),
    head().eq("approval_status", "suspended"),
    head().eq("approval_status", "rejected"),
    head().eq("is_online", true),
  ])
  if (results.some((r) => r.error)) return null
  const [all, approved, pending, suspended, rejected, online] = results.map(
    (r) => r.count ?? 0
  ) as [number, number, number, number, number, number]
  return { all, approved, pending, suspended, rejected, online }
}

/** One rider with profile, documents, application and live eligibility. */
export async function getRiderDetail(
  id: string
): Promise<RiderDetail | null | Failed> {
  if (!UUID_RE.test(id)) return null
  const supabase = await createClient()

  const { data, error } = await supabase
    .from("riders")
    .select(
      `${RIDER_COLUMNS}, vehicle_model, driving_license_number, emergency_contact_phone, suspension_reason, approved_at, last_online_at, online_earnings_payable_paise, last_commission_settled_at, application_id, account:profiles!riders_user_id_fkey(email, account_status, avatar_url)`
    )
    .eq("id", id)
    .maybeSingle()
  if (error) return { error: true }
  if (!data) return null

  const [documents, application, eligibility, v2Eligibility] =
    await Promise.all([
      loadDocuments(supabase, data.id),
      data.application_id
        ? supabase
            .from("rider_applications")
            .select("city_area, experience_years")
            .eq("id", data.application_id)
            .maybeSingle()
            .then((r) => r.data)
        : Promise.resolve(null),
      supabase
        .rpc("get_rider_eligibility_status", { p_rider_id: data.id })
        .then(({ data: result, error: rpcError }) => {
          if (rpcError) return null
          const parsed = riderEligibilityStatusSchema.safeParse(result)
          return parsed.success ? parsed.data : null
        }),
      supabase
        .rpc("get_driver_v2_eligibility", { p_rider_id: data.id })
        .then(({ data: result, error: rpcError }) => {
          if (rpcError) return null
          const parsed = driverV2EligibilitySchema.safeParse(result)
          return parsed.success ? parsed.data : null
        }),
    ])

  const account = one(data.account)
  return {
    ...toRiderRow(data as unknown as RiderRecord),
    email: account?.email ?? null,
    accountStatus: account?.account_status ?? null,
    avatarPath: account?.avatar_url ?? null,
    vehicleModel: data.vehicle_model,
    licenseNumber: data.driving_license_number,
    emergencyContactPhone: data.emergency_contact_phone,
    suspensionReason: data.suspension_reason,
    approvedAt: data.approved_at,
    lastOnlineAt: data.last_online_at,
    onlineEarningsPayablePaise: data.online_earnings_payable_paise,
    lastCommissionSettledAt: data.last_commission_settled_at,
    cityArea: application?.city_area ?? null,
    experienceYears: application?.experience_years ?? null,
    applicationId: data.application_id,
    documents,
    eligibility,
    v2Eligibility,
  }
}
