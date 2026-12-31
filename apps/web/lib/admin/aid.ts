import "server-only"

import { createClient } from "@/lib/supabase/server"

import type { Paged } from "./blood"
import { cleanSearch } from "./users"
import {
  AID_FILTER_STATUSES,
  AID_FILTERS,
  AID_URGENCIES,
  type AidFilter,
  type AidQueueItem,
  CHECKLIST_ITEMS,
  DOCUMENT_KIND_LABELS,
  type AidApplication,
  type AidCase,
  type AidStatus,
  type AidUrgency,
  type CaseDocument,
  type ChecklistItem,
  type DocumentStatus,
  type DuplicateMatch,
  type TimelineEvent,
} from "./aid-meta"

const BUCKET = "medical-aid-documents"
const SIGNED_URL_SECONDS = 10 * 60

const rupees = (paise: number | null) =>
  paise === null ? null : Math.round(paise / 100)

const daysSince = (iso: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000))

const LIST_COLUMNS =
  "id, reference, patient_name, hospital_name, hospital_city, diagnosis, amount_requested_paise, urgency, status, created_at, updated_at"

type ListRecord = {
  id: string
  reference: string
  patient_name: string
  hospital_name: string
  hospital_city: string
  diagnosis: string
  amount_requested_paise: number
  urgency: AidApplication["urgency"]
  status: AidStatus
  created_at: string
  updated_at: string
}

const DONE: AidStatus[] = ["paid", "closed", "rejected"]

function toApplication(r: ListRecord): AidApplication {
  return {
    id: r.id,
    reference: r.reference,
    patient: r.patient_name,
    hospital: r.hospital_name,
    city: r.hospital_city,
    treatment: r.diagnosis,
    amountRequested: rupees(r.amount_requested_paise) ?? 0,
    urgency: r.urgency,
    status: r.status,
    receivedOn: r.created_at.slice(0, 10),
    createdAt: r.created_at,
    // Days waiting since received; finished cases stop counting at their last update.
    daysPending: DONE.includes(r.status)
      ? Math.max(0, daysSince(r.created_at) - daysSince(r.updated_at))
      : daysSince(r.created_at),
  }
}

/** Applications per page on the list. */
export const AID_PAGE_SIZE = 20

/** Valid urgency from a query-string value, or null. */
export function parseAidUrgency(value: string | undefined): AidUrgency | null {
  return AID_URGENCIES.includes(value as AidUrgency)
    ? (value as AidUrgency)
    : null
}

/** Valid status tab from a query-string value; "active" by default. */
export function parseAidFilter(value: string | undefined): AidFilter {
  return AID_FILTERS.includes(value as AidFilter)
    ? (value as AidFilter)
    : "active"
}

/**
 * Applications, newest first, one page at a time.
 * Search: reference, patient, applicant, hospital, diagnosis or phone.
 */
export async function listAidApplications({
  filter,
  query,
  urgency,
  page,
}: {
  filter: AidFilter
  query: string
  urgency: AidUrgency | null
  page: number
}): Promise<Paged<AidApplication> | { error: true }> {
  const supabase = await createClient()
  const safePage = Math.max(1, Math.floor(page) || 1)
  const from = (safePage - 1) * AID_PAGE_SIZE
  let request = supabase
    .from("medical_aid_applications")
    .select(LIST_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + AID_PAGE_SIZE - 1)

  const statuses = AID_FILTER_STATUSES[filter]
  if (statuses.length) request = request.in("status", statuses)
  if (urgency) request = request.eq("urgency", urgency)
  const term = cleanSearch(query)
  if (term) {
    const digits = term.replace(/\D/g, "")
    const parts = [
      `reference.ilike.%${term}%`,
      `patient_name.ilike.%${term}%`,
      `applicant_name.ilike.%${term}%`,
      `hospital_name.ilike.%${term}%`,
      `diagnosis.ilike.%${term}%`,
    ]
    if (digits.length >= 3) parts.push(`phone.ilike.%${digits}%`)
    request = request.or(parts.join(","))
  }

  const { data, count, error } = await request
  if (error) return { error: true }
  return {
    rows: (data as unknown as ListRecord[]).map(toApplication),
    total: count ?? 0,
    page: safePage,
    pageSize: AID_PAGE_SIZE,
  }
}

export type AidCounts = Record<AidFilter, number>

/** Number of applications per status tab (head-only counts). */
export async function countAidApplications(): Promise<AidCounts | null> {
  const supabase = await createClient()
  const entries = await Promise.all(
    AID_FILTERS.map(async (filter) => {
      let request = supabase
        .from("medical_aid_applications")
        .select("id", { count: "exact", head: true })
      const statuses = AID_FILTER_STATUSES[filter]
      if (statuses.length) request = request.in("status", statuses)
      const { count, error } = await request
      return [filter, error ? null : (count ?? 0)] as const
    })
  )
  if (entries.some(([, count]) => count === null)) return null
  return Object.fromEntries(entries) as AidCounts
}

// ---------------------------------------------------------------------------
// Verification and committee queues
// ---------------------------------------------------------------------------

const QUEUE_COLUMNS = `${LIST_COLUMNS}, phone, admission_status, estimated_cost_paise, monthly_income_paise, family_members, checklist, approved_amount_paise, decision_notes, documents:medical_aid_documents(status)`

type QueueRecord = ListRecord & {
  phone: string
  admission_status: "admitted" | "scheduled"
  estimated_cost_paise: number
  monthly_income_paise: number
  family_members: number
  checklist: Record<string, boolean> | null
  approved_amount_paise: number | null
  decision_notes: string | null
  documents: { status: DocumentStatus }[]
}

const URGENCY_RANK = { urgent: 0, normal: 1 } as const

function toQueueItem(r: QueueRecord): AidQueueItem {
  const documents = { verified: 0, pending: 0, rejected: 0, superseded: 0 }
  for (const doc of r.documents ?? []) documents[doc.status] += 1
  return {
    ...toApplication(r),
    phone: r.phone,
    admission: r.admission_status,
    estimate: rupees(r.estimated_cost_paise) ?? 0,
    monthlyIncome: rupees(r.monthly_income_paise) ?? 0,
    familyMembers: r.family_members,
    checklistDone: CHECKLIST_ITEMS.filter((c) => r.checklist?.[c.key] === true)
      .length,
    documents,
    approvedAmount: rupees(r.approved_amount_paise),
    decisionNotes: r.decision_notes,
    updatedAt: r.updated_at,
  }
}

function matchesQuery(item: AidQueueItem, query: string) {
  const term = query.trim().toLowerCase()
  if (!term) return true
  const digits = term.replace(/\D/g, "")
  return (
    [item.reference, item.patient, item.hospital, item.treatment, item.city]
      .join(" ")
      .toLowerCase()
      .includes(term) ||
    (digits.length >= 3 && item.phone.includes(digits))
  )
}

/** Most urgent first, then the one waiting longest. */
const byPriority = (a: AidQueueItem, b: AidQueueItem) =>
  URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] ||
  a.createdAt.localeCompare(b.createdAt)

/** Cases waiting for verification (new and under verification). */
export async function listVerificationQueue(): Promise<
  AidQueueItem[] | { error: true }
> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("medical_aid_applications")
    .select(QUEUE_COLUMNS)
    .in("status", ["new", "under_verification"])
    .limit(300)
  if (error) return { error: true }
  return (data as unknown as QueueRecord[]).map(toQueueItem).sort(byPriority)
}

/** Cases waiting for the committee, and the latest decisions. */
export async function listCommitteeQueue(): Promise<
  { awaiting: AidQueueItem[]; decided: AidQueueItem[] } | { error: true }
> {
  const supabase = await createClient()
  const [awaiting, decided] = await Promise.all([
    supabase
      .from("medical_aid_applications")
      .select(QUEUE_COLUMNS)
      .eq("status", "committee_review")
      .limit(300),
    supabase
      .from("medical_aid_applications")
      .select(QUEUE_COLUMNS)
      .not("decision", "is", null)
      .order("updated_at", { ascending: false })
      .limit(50),
  ])
  if (awaiting.error || decided.error) return { error: true }
  return {
    awaiting: (awaiting.data as unknown as QueueRecord[])
      .map(toQueueItem)
      .sort(byPriority),
    decided: (decided.data as unknown as QueueRecord[]).map(toQueueItem),
  }
}

export { matchesQuery as aidQueueMatches }

/** Sidebar counts: new applications, verification queue, committee queue. */
export async function countAidQueues(): Promise<{
  applications: number | null
  verification: number | null
  committee: number | null
}> {
  const supabase = await createClient()
  const count = async (statuses: AidStatus[]) => {
    const { count, error } = await supabase
      .from("medical_aid_applications")
      .select("id", { count: "exact", head: true })
      .in("status", statuses)
    return error ? null : (count ?? 0)
  }
  const [applications, verification, committee] = await Promise.all([
    count(["new"]),
    count(["new", "under_verification"]),
    count(["committee_review"]),
  ])
  return { applications, verification, committee }
}

const ACTION_TITLES: Record<string, string> = {
  "aid.verify": "Verification started",
  "aid.verify_file": "Document verified",
  "aid.reject_file": "Document rejected, new copy needed",
  "aid.checklist": "Checklist updated",
  "aid.committee_review": "Sent to the committee",
  "aid.approved": "Committee approved the full amount",
  "aid.partially_approved": "Committee approved part of the amount",
  "aid.rejected": "Committee rejected the application",
  "aid.record_hospital_payment": "Payment to hospital recorded",
  "aid.close": "Case closed",
}

const DECISION_ACTIONS = new Set([
  "aid.approved",
  "aid.partially_approved",
  "aid.rejected",
])

type AuditRow = {
  action: string
  created_at: string
  after_state: {
    document_id?: string | null
    amount_paise?: number | null
  } | null
  actor: { full_name: string } | null
}

const timelineDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  })

function toTimeline(
  receivedAt: string,
  rows: AuditRow[],
  documents: CaseDocument[]
): TimelineEvent[] {
  const events = rows.map((row): TimelineEvent => {
    const { document_id, amount_paise } = row.after_state ?? {}
    const parts: string[] = []
    if (document_id) {
      const doc = documents.find((d) => d.id === document_id)
      if (doc) parts.push(`${doc.kind}: ${doc.name}`)
    }
    if (typeof amount_paise === "number")
      parts.push(`₹${(amount_paise / 100).toLocaleString("en-IN")}`)
    if (row.actor) parts.push(`by ${row.actor.full_name}`)
    return {
      at: timelineDate(row.created_at),
      title: ACTION_TITLES[row.action] ?? row.action,
      detail: parts.join(" · ") || undefined,
      tone:
        row.action === "aid.record_hospital_payment"
          ? "success"
          : DECISION_ACTIONS.has(row.action)
            ? "tertiary"
            : "neutral",
    }
  })
  return [
    {
      at: timelineDate(receivedAt),
      title: "Application received (website)",
      tone: "primary",
    },
    ...events,
  ]
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  })

/** One case by its reference (`AID-2026-0001`), with documents, checklist, timeline and duplicates. */
export async function getAidCase(reference: string): Promise<AidCase | null> {
  if (!/^AID-\d{4}-\d{4,}$/.test(reference)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("medical_aid_applications")
    .select(
      `*, documents:medical_aid_documents(id, kind, storage_path, file_name, mime_type, size_bytes, status, created_at)`
    )
    .eq("reference", reference)
    .maybeSingle()
  if (error || !data) return null
  const r = data as unknown as ListRecord &
    Record<string, unknown> & {
      documents: {
        id: string
        kind: string
        storage_path: string
        file_name: string
        size_bytes: number
        status: DocumentStatus
        created_at: string
      }[]
      checklist: Record<string, boolean> | null
    }

  const [audit, duplicates, signed] = await Promise.all([
    supabase
      .from("audit_logs")
      .select(
        "action, created_at, after_state, actor:profiles!audit_logs_actor_id_fkey(full_name)"
      )
      .eq("entity_type", "medical_aid_application")
      .eq("entity_id", r.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("medical_aid_applications")
      .select(
        "reference, phone, patient_name, patient_age, status, paid_amount_paise, created_at"
      )
      .neq("id", r.id)
      .or(
        `phone.eq.${String(r.phone)},and(patient_name.ilike.${escapeLike(String(r.patient_name))},patient_age.eq.${Number(r.patient_age)})`
      )
      .order("created_at", { ascending: false })
      .limit(5),
    r.documents.length
      ? supabase.storage.from(BUCKET).createSignedUrls(
          r.documents.map((d) => d.storage_path),
          SIGNED_URL_SECONDS
        )
      : Promise.resolve({ data: [], error: null }),
  ])

  const events = (audit.data ?? []) as unknown as AuditRow[]
  const urls = new Map<string, string>()
  for (const item of signed.data ?? []) {
    if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl)
  }

  const checklist: ChecklistItem[] = CHECKLIST_ITEMS.map((item) => ({
    key: item.key,
    label: item.label,
    done: r.checklist?.[item.key] === true,
  }))

  const documents: CaseDocument[] = [...r.documents]
    .sort(
      (a, b) =>
        a.kind.localeCompare(b.kind) || a.file_name.localeCompare(b.file_name)
    )
    .map((d) => ({
      id: d.id,
      name: d.file_name,
      kind: DOCUMENT_KIND_LABELS[d.kind] ?? d.kind,
      size: formatSize(d.size_bytes),
      uploadedOn: shortDate(d.created_at),
      status: d.status,
      url: urls.get(d.storage_path) ?? null,
    }))

  const dupes: DuplicateMatch[] = (duplicates.data ?? []).map((d) => ({
    reference: d.reference,
    matchedOn:
      d.phone === r.phone ? "Same phone number" : "Same patient name and age",
    status: d.status as AidStatus,
    paid: rupees(d.paid_amount_paise),
    receivedOn: d.created_at.slice(0, 10),
  }))

  return {
    ...toApplication(r),
    ageGender: `${r.patient_age} yrs · ${r.patient_gender}`,
    applicant: String(r.applicant_name),
    relation: String(r.relation),
    primaryPhone: String(r.phone),
    altPhone: (r.alt_phone as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    address: String(r.address),
    applicantCity: String(r.city),
    admission:
      r.admission_status === "admitted"
        ? "Currently admitted"
        : "Treatment scheduled",
    hospitalFull: `${r.hospital_name}, ${r.hospital_city}`,
    doctor: String(r.treating_doctor),
    hospitalEstimate: rupees(r.estimated_cost_paise as number) ?? 0,
    monthlyIncome: rupees(r.monthly_income_paise as number) ?? 0,
    familyMembers: Number(r.family_members),
    otherSupport: (r.other_support as string | null) ?? null,
    submittedOn: r.created_at,
    approvedAmount: rupees(r.approved_amount_paise as number | null),
    decisionNotes: (r.decision_notes as string | null) ?? null,
    decidedAt:
      events.find((e) => DECISION_ACTIONS.has(e.action))?.created_at ?? null,
    paidAmount: rupees(r.paid_amount_paise as number | null),
    paymentReference: (r.bank_reference as string | null) ?? null,
    paidOn: (r.paid_on as string | null) ?? null,
    verifier:
      events.find((e) => e.action === "aid.verify")?.actor?.full_name ?? null,
    duplicates: dupes,
    documents,
    checklist,
    timeline: toTimeline(r.created_at, events, documents),
  }
}

/** Escapes `%`, `_` and PostgREST separators for an exact, case-insensitive match. */
function escapeLike(value: string) {
  return `"${value.replace(/["\\]/g, "\\$&").replace(/[%_]/g, "\\$&")}"`
}
