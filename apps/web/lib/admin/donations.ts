import "server-only"

import { createClient } from "@/lib/supabase/server"

import {
  DONATION_TABS,
  type AdminDonation,
  type DonationFilter,
  type DonationTab,
} from "./donations-meta"
import { istDay } from "./ist-day"
import type { Paged } from "./riders"

type Failed = { error: true }
type Supabase = Awaited<ReturnType<typeof createClient>>

const PAGE_SIZE = 20
/** The database returns at most this many rows per read. */
const EXPORT_CHUNK = 1000

const COLUMNS =
  "id, razorpay_order_id, razorpay_payment_id, created_at, captured_at, donor_name, donor_email, donor_phone, donor_pan, donor_address, amount_paise, requires_80g, status, receipt_number, notes, failure_reason"

function filtered(
  supabase: Supabase,
  { tab, tax, from, to }: DonationFilter,
  head = false
) {
  let query = supabase
    .from("donations")
    .select(COLUMNS, { count: "exact", head })
  if (tab !== "all") query = query.eq("status", tab)
  if (tax) query = query.eq("requires_80g", tax === "yes")
  const first = istDay(from ?? undefined)
  if (first) query = query.gte("created_at", first.from)
  const last = istDay(to ?? undefined)
  if (last) query = query.lt("created_at", last.to)
  return query
}

type Row = NonNullable<Awaited<ReturnType<typeof filtered>>["data"]>[number]

const toDonation = (d: Row): AdminDonation => ({
  id: d.id,
  orderId: d.razorpay_order_id,
  paymentId: d.razorpay_payment_id,
  createdAt: d.created_at,
  capturedAt: d.captured_at,
  donor: d.donor_name,
  email: d.donor_email,
  phone: d.donor_phone,
  pan: d.donor_pan,
  address: d.donor_address,
  amountPaise: d.amount_paise,
  requires80g: d.requires_80g,
  status: d.status,
  receiptNumber: d.receipt_number,
  notes: d.notes,
  failureReason: d.failure_reason,
})

/** One page of donations, newest first. */
export async function listDonations(
  filter: DonationFilter,
  page: number
): Promise<Paged<AdminDonation> | Failed> {
  const supabase = await createClient()
  const from = (page - 1) * PAGE_SIZE
  const { data, error, count } = await filtered(supabase, filter)
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + PAGE_SIZE - 1)
  if (error) return { error: true }
  return {
    rows: data.map(toDonation),
    total: count ?? data.length,
    page,
    pageSize: PAGE_SIZE,
  }
}

/** Every donation that matches the filter, for the export file. */
export async function listAllDonations(
  filter: DonationFilter
): Promise<AdminDonation[] | null> {
  const supabase = await createClient()
  const rows: AdminDonation[] = []
  for (let from = 0; ; from += EXPORT_CHUNK) {
    const { data, error } = await filtered(supabase, filter)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + EXPORT_CHUNK - 1)
    if (error) return null
    rows.push(...data.map(toDonation))
    if (data.length < EXPORT_CHUNK) return rows
  }
}

/** Donations per status tab, with the other filters applied. */
export async function countDonations(
  filter: DonationFilter
): Promise<Record<DonationTab, number> | null> {
  const supabase = await createClient()
  const results = await Promise.all(
    DONATION_TABS.map(({ value }) =>
      filtered(supabase, { ...filter, tab: value }, true)
    )
  )
  if (results.some((r) => r.error)) return null
  return Object.fromEntries(
    DONATION_TABS.map((t, i) => [t.value, results[i]!.count ?? 0])
  ) as Record<DonationTab, number>
}
