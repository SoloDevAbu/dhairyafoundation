import "server-only"

import type {
  BloodGroup,
  BloodRequestStatus,
  BloodRequestUrgency,
} from "@workspace/shared"
import { BLOOD_GROUPS } from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

import { cleanSearch } from "./users"

/** Blood lists show this many rows per page. */
export const BLOOD_PAGE_SIZE = 20

export type Paged<T> = {
  rows: T[]
  total: number
  page: number
  pageSize: number
}

type Failed = { error: true }

const pageRange = (page: number, size = BLOOD_PAGE_SIZE) => {
  const safe = Math.max(1, Math.floor(page) || 1)
  const from = (safe - 1) * size
  return { page: safe, from, to: from + size - 1 }
}

/** Valid blood group from a query-string value, or null. */
export function parseBloodGroup(value: string | undefined): BloodGroup | null {
  return BLOOD_GROUPS.includes(value as BloodGroup)
    ? (value as BloodGroup)
    : null
}

/** YYYY-MM-DD, `days` before today (server time, UTC). */
function daysAgo(days: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------
// Blood requests
// ---------------------------------------------------------------------------

export const REQUEST_FILTERS = [
  "active",
  "open",
  "in_progress",
  "fulfilled",
  "closed",
  "all",
] as const
export type RequestFilter = (typeof REQUEST_FILTERS)[number]

const REQUEST_FILTER_STATUSES: Record<RequestFilter, BloodRequestStatus[]> = {
  active: ["open", "in_progress"],
  open: ["open"],
  in_progress: ["in_progress"],
  fulfilled: ["fulfilled"],
  closed: ["cancelled", "expired"],
  all: [],
}

export type BloodRequestRow = {
  id: string
  patientName: string
  requesterName: string
  requesterPhone: string
  bloodGroup: BloodGroup
  units: number
  urgency: BloodRequestUrgency
  hospitalName: string
  hospitalAddress: string
  neededBy: string | null
  status: BloodRequestStatus
  notifiedCount: number
  broadcastAt: string | null
  createdAt: string
}

export type BloodRequestDetail = BloodRequestRow & {
  adminNotes: string | null
  handledBy: string | null
  updatedAt: string
  /** The request was sent by a signed-in user. */
  fromAccount: boolean
}

const REQUEST_COLUMNS =
  "id, patient_name, requester_name, requester_phone, blood_group, units_required, urgency, hospital_name, hospital_address, needed_by, status, notified_users_count, broadcast_sent_at, created_at"

type RequestRecord = {
  id: string
  patient_name: string
  requester_name: string
  requester_phone: string
  blood_group: BloodGroup
  units_required: number
  urgency: BloodRequestUrgency
  hospital_name: string
  hospital_address: string
  needed_by: string | null
  status: BloodRequestStatus
  notified_users_count: number
  broadcast_sent_at: string | null
  created_at: string
}

const toRequestRow = (r: RequestRecord): BloodRequestRow => ({
  id: r.id,
  patientName: r.patient_name,
  requesterName: r.requester_name,
  requesterPhone: r.requester_phone,
  bloodGroup: r.blood_group,
  units: r.units_required,
  urgency: r.urgency,
  hospitalName: r.hospital_name,
  hospitalAddress: r.hospital_address,
  neededBy: r.needed_by,
  status: r.status,
  notifiedCount: r.notified_users_count,
  broadcastAt: r.broadcast_sent_at,
  createdAt: r.created_at,
})

/** Blood requests, newest first. Search: patient, requester, hospital, phone. */
export async function listBloodRequests({
  filter,
  query,
  bloodGroup,
  page,
}: {
  filter: RequestFilter
  query: string
  bloodGroup: BloodGroup | null
  page: number
}): Promise<Paged<BloodRequestRow> | Failed> {
  const supabase = await createClient()
  const range = pageRange(page)
  let request = supabase
    .from("blood_requests")
    .select(REQUEST_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(range.from, range.to)

  const statuses = REQUEST_FILTER_STATUSES[filter]
  if (statuses.length) request = request.in("status", statuses)
  if (bloodGroup) request = request.eq("blood_group", bloodGroup)
  const term = cleanSearch(query)
  if (term) {
    const digits = term.replace(/\D/g, "")
    const parts = [
      `patient_name.ilike.%${term}%`,
      `requester_name.ilike.%${term}%`,
      `hospital_name.ilike.%${term}%`,
    ]
    if (digits.length >= 3) parts.push(`requester_phone.ilike.%${digits}%`)
    request = request.or(parts.join(","))
  }

  const { data, count, error } = await request
  if (error) return { error: true }
  return {
    rows: (data ?? []).map(toRequestRow),
    total: count ?? 0,
    page: range.page,
    pageSize: BLOOD_PAGE_SIZE,
  }
}

export type RequestCounts = Record<RequestFilter, number>

/** Number of requests per tab (head-only counts). */
export async function countBloodRequests(): Promise<RequestCounts | null> {
  const supabase = await createClient()
  const entries = await Promise.all(
    REQUEST_FILTERS.map(async (filter) => {
      let request = supabase
        .from("blood_requests")
        .select("id", { count: "exact", head: true })
      const statuses = REQUEST_FILTER_STATUSES[filter]
      if (statuses.length) request = request.in("status", statuses)
      const { count, error } = await request
      return [filter, error ? null : (count ?? 0)] as const
    })
  )
  if (entries.some(([, count]) => count === null)) return null
  return Object.fromEntries(entries) as RequestCounts
}

/** Open urgent / critical requests for the dashboard, most recent first. */
export async function listUrgentOpenRequests(
  limit = 5
): Promise<BloodRequestRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("blood_requests")
    .select(REQUEST_COLUMNS)
    .in("status", ["open", "in_progress"])
    .in("urgency", ["urgent", "critical"])
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) return []
  return (data ?? []).map(toRequestRow)
}

/** One request with the admin who last handled it. */
export async function getBloodRequest(
  id: string
): Promise<BloodRequestDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("blood_requests")
    .select(
      `${REQUEST_COLUMNS}, admin_notes, handled_by, updated_at, user_id, handler:profiles!blood_requests_handled_by_fkey(full_name)`
    )
    .eq("id", id)
    .maybeSingle()
  if (error || !data) return null
  const handler = Array.isArray(data.handler) ? data.handler[0] : data.handler
  return {
    ...toRequestRow(data),
    adminNotes: data.admin_notes,
    handledBy: handler?.full_name ?? null,
    updatedAt: data.updated_at,
    fromAccount: data.user_id !== null,
  }
}

export type DonorResponse = { id: string; name: string; respondedAt: string }

/** Donors who agreed to this request and can still give, first reply first. */
export async function getDonorResponses(
  requestId: string
): Promise<DonorResponse[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("get_blood_request_responses", {
    p_request_id: requestId,
  })
  if (error) return null
  return data.map((r) => ({
    id: r.response_id,
    name: r.donor_name,
    respondedAt: r.responded_at,
  }))
}

// ---------------------------------------------------------------------------
// Donors
// ---------------------------------------------------------------------------

export const DONOR_FILTERS = [
  "all",
  "available",
  "eligible",
  "unverified",
  "paused",
] as const
export type DonorFilter = (typeof DONOR_FILTERS)[number]
/** List filters, plus the verification queue (unverified and available). */
export type DonorListFilter = DonorFilter | "queue"

export type DonorRow = {
  id: string
  name: string
  phone: string
  email: string | null
  bloodGroup: BloodGroup
  age: number | null
  cityArea: string
  isAvailable: boolean
  isVerified: boolean
  lastDonatedOn: string | null
  notes: string | null
  /** Linked to an app account. */
  hasAccount: boolean
  createdAt: string
}

type DonorRecord = {
  id: string
  full_name: string
  phone: string
  email: string | null
  blood_group: BloodGroup
  age: number | null
  city_area: string
  is_available: boolean
  is_verified: boolean
  last_donated_on: string | null
  notes: string | null
  user_id: string | null
  created_at: string
}

const DONOR_COLUMNS =
  "id, full_name, phone, email, blood_group, age, city_area, is_available, is_verified, last_donated_on, notes, user_id, created_at"

const toDonorRow = (d: DonorRecord): DonorRow => ({
  id: d.id,
  name: d.full_name,
  phone: d.phone,
  email: d.email,
  bloodGroup: d.blood_group,
  age: d.age,
  cityArea: d.city_area,
  isAvailable: d.is_available,
  isVerified: d.is_verified,
  lastDonatedOn: d.last_donated_on,
  notes: d.notes,
  hasAccount: d.user_id !== null,
  createdAt: d.created_at,
})

type DonorFilterOps = {
  available?: boolean
  verified?: boolean
  /** PostgREST `or` filter. */
  or?: string
}

/** What a donor tab filters on. */
function donorFilterOps(filter: DonorListFilter): DonorFilterOps {
  switch (filter) {
    case "queue":
      return { verified: false, available: true }
    case "available":
      return { available: true }
    case "eligible":
      // Available, verified and past the 90-day gap: who gets alerts.
      return {
        available: true,
        verified: true,
        or: `last_donated_on.is.null,last_donated_on.lte.${daysAgo(90)}`,
      }
    case "unverified":
      return { verified: false }
    case "paused":
      return { available: false }
    default:
      return {}
  }
}

/** Donors, newest first. Search: name, phone, area. */
export async function listDonors({
  filter,
  query,
  bloodGroup,
  page,
  oldestFirst = false,
}: {
  filter: DonorListFilter
  query: string
  bloodGroup: BloodGroup | null
  page: number
  oldestFirst?: boolean
}): Promise<Paged<DonorRow> | Failed> {
  const supabase = await createClient()
  const range = pageRange(page)
  let request = supabase
    .from("blood_donors")
    .select(DONOR_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: oldestFirst })
    .range(range.from, range.to)
  const ops = donorFilterOps(filter)
  if (ops.available !== undefined) {
    request = request.eq("is_available", ops.available)
  }
  if (ops.verified !== undefined) {
    request = request.eq("is_verified", ops.verified)
  }
  if (ops.or) request = request.or(ops.or)
  if (bloodGroup) request = request.eq("blood_group", bloodGroup)
  const term = cleanSearch(query)
  if (term) {
    const digits = term.replace(/\D/g, "")
    const parts = [`full_name.ilike.%${term}%`, `city_area.ilike.%${term}%`]
    if (digits.length >= 3) parts.push(`phone.ilike.%${digits}%`)
    request = request.or(parts.join(","))
  }

  const { data, count, error } = await request
  if (error) return { error: true }
  return {
    rows: (data ?? []).map(toDonorRow),
    total: count ?? 0,
    page: range.page,
    pageSize: BLOOD_PAGE_SIZE,
  }
}

export type DonorCounts = Record<DonorFilter, number>

export async function countDonors(): Promise<DonorCounts | null> {
  const supabase = await createClient()
  const entries = await Promise.all(
    DONOR_FILTERS.map(async (filter) => {
      const ops = donorFilterOps(filter)
      let request = supabase
        .from("blood_donors")
        .select("id", { count: "exact", head: true })
      if (ops.available !== undefined) {
        request = request.eq("is_available", ops.available)
      }
      if (ops.verified !== undefined) {
        request = request.eq("is_verified", ops.verified)
      }
      if (ops.or) request = request.or(ops.or)
      const { count, error } = await request
      return [filter, error ? null : (count ?? 0)] as const
    })
  )
  if (entries.some(([, count]) => count === null)) return null
  return Object.fromEntries(entries) as DonorCounts
}

/** Unverified donors waiting in the verification queue (sidebar badge). */
export async function countUnverifiedDonors(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("blood_donors")
    .select("id", { count: "exact", head: true })
    .eq("is_verified", false)
    .eq("is_available", true)
  return error ? null : (count ?? 0)
}

export type MatchingDonor = DonorRow & { cooldownEligible: boolean }

/**
 * Donors who can be called for a request: same blood group, available, past
 * the 90-day gap (`admin_search_blood_donors`). Optional area filter.
 */
export async function searchMatchingDonors({
  bloodGroup,
  area,
  onlyVerified,
  page = 1,
  pageSize = BLOOD_PAGE_SIZE,
}: {
  bloodGroup: BloodGroup | null
  area?: string
  onlyVerified?: boolean
  page?: number
  pageSize?: number
}): Promise<Paged<MatchingDonor> | Failed> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("admin_search_blood_donors", {
    p_blood_group: bloodGroup ?? undefined,
    p_city_area: area ? cleanSearch(area) || undefined : undefined,
    p_only_available: true,
    p_only_eligible_cooldown: true,
    p_only_verified: onlyVerified ? true : undefined,
    p_page: Math.max(1, Math.floor(page) || 1),
    p_page_size: pageSize,
  })
  if (error || !data) return { error: true }
  const result = data as {
    items?: (DonorRecord & { is_cooldown_eligible?: boolean })[]
    pagination?: { page: number; page_size: number; total: number }
  }
  return {
    rows: (result.items ?? []).map((item) => ({
      ...toDonorRow(item),
      cooldownEligible: item.is_cooldown_eligible ?? true,
    })),
    total: result.pagination?.total ?? 0,
    page: result.pagination?.page ?? 1,
    pageSize: result.pagination?.page_size ?? pageSize,
  }
}

// ---------------------------------------------------------------------------
// Contact enquiries
// ---------------------------------------------------------------------------

export const ENQUIRY_FILTERS = ["open", "responded", "closed", "all"] as const
export type EnquiryFilter = (typeof ENQUIRY_FILTERS)[number]
export type EnquiryStatus = Exclude<EnquiryFilter, "all">

export type EnquiryRow = {
  id: string
  name: string
  phone: string | null
  email: string | null
  subject: string
  message: string
  status: EnquiryStatus
  createdAt: string
}

/** Enquiries; open ones oldest first (first come, first served). */
export async function listEnquiries({
  filter,
  query,
  page,
}: {
  filter: EnquiryFilter
  query: string
  page: number
}): Promise<Paged<EnquiryRow> | Failed> {
  const supabase = await createClient()
  const range = pageRange(page)
  let request = supabase
    .from("contact_enquiries")
    .select(
      "id, full_name, phone, email, subject, message, status, created_at",
      {
        count: "exact",
      }
    )
    .order("created_at", { ascending: filter === "open" })
    .range(range.from, range.to)
  if (filter !== "all") request = request.eq("status", filter)
  const term = cleanSearch(query)
  if (term) {
    request = request.or(
      [
        `full_name.ilike.%${term}%`,
        `email.ilike.%${term}%`,
        `subject.ilike.%${term}%`,
        `phone.ilike.%${term.replace(/\D/g, "") || term}%`,
      ].join(",")
    )
  }
  const { data, count, error } = await request
  if (error) return { error: true }
  return {
    rows: (data ?? []).map((e) => ({
      id: e.id,
      name: e.full_name,
      phone: e.phone,
      email: e.email,
      subject: e.subject,
      message: e.message,
      status: e.status as EnquiryStatus,
      createdAt: e.created_at,
    })),
    total: count ?? 0,
    page: range.page,
    pageSize: BLOOD_PAGE_SIZE,
  }
}

export type EnquiryCounts = Record<EnquiryFilter, number>

export async function countEnquiries(): Promise<EnquiryCounts | null> {
  const supabase = await createClient()
  const entries = await Promise.all(
    ENQUIRY_FILTERS.map(async (filter) => {
      let request = supabase
        .from("contact_enquiries")
        .select("id", { count: "exact", head: true })
      if (filter !== "all") request = request.eq("status", filter)
      const { count, error } = await request
      return [filter, error ? null : (count ?? 0)] as const
    })
  )
  if (entries.some(([, count]) => count === null)) return null
  return Object.fromEntries(entries) as EnquiryCounts
}

/** Open contact enquiries (sidebar badge). */
export async function countOpenEnquiries(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("contact_enquiries")
    .select("id", { count: "exact", head: true })
    .eq("status", "open")
  return error ? null : (count ?? 0)
}

/** Requests nobody has picked up yet (sidebar badge). */
export async function countOpenBloodRequests(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("blood_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "open")
  return error ? null : (count ?? 0)
}
