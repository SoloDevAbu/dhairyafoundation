import "server-only"

import type { Kpi, StatusCount } from "@/lib/admin-dashboard-content"
import { createClient } from "@/lib/supabase/server"

import { countAidApplications, listAidApplications } from "./aid"
import { activityText } from "./audit-meta"
import {
  istMonthStart,
  toCityFunnel,
  toDeliveryHealth,
  type ActivityRow,
  type FunnelMetrics,
} from "./dashboard-meta"
import { formatPaise } from "./rider-meta"

/** The parts of `admin_get_dashboard_stats` the dashboard shows. */
type Stats = {
  v2: {
    requests_total: number
    requests_collecting: number
    bookings_total: number
    bookings_confirmed: number
    active_journeys: number
    bookings_completed: number
    bookings_no_show: number
    bookings_cancelled: number
  }
  riders: {
    total: number
    approved: number
    pending_applications: number
    dues_blocked: number
    total_commission_due_paise: number
  }
  finance: { donations_captured_count: number; donations_total_paise: number }
  blood: {
    total_donors: number
    available_donors: number
    verified_donors: number
    requests_open: number
    requests_in_progress: number
    requests_fulfilled: number
  }
  support: { complaints_open: number; contact_enquiries_open: number }
}

const n = (value: number) => value.toLocaleString("en-IN")

/** Real operations numbers for this month. Null when they cannot be loaded. */
export async function getOperationsKpis(): Promise<Kpi[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("admin_get_dashboard_stats", {
    p_from_date: istMonthStart(new Date()),
  })
  if (error || !data) return null
  const { v2, riders, finance, blood, support } = data as unknown as Stats

  return [
    {
      label: "Ambulance requests this month",
      value: n(v2.requests_total),
      note: `${n(v2.requests_collecting)} waiting for drivers now`,
      icon: "clipboard",
      noteTone: "primary",
    },
    {
      label: "Ambulance bookings this month",
      value: n(v2.bookings_total),
      note: `${n(v2.active_journeys)} live, ${n(v2.bookings_confirmed)} upcoming`,
      icon: "truck",
      noteTone: "success",
    },
    {
      label: "Trips completed this month",
      value: n(v2.bookings_completed),
      note: `${n(v2.bookings_cancelled)} cancelled, ${n(v2.bookings_no_show)} no-show`,
      icon: "circle-check",
      iconTone: "success",
      noteTone: "neutral",
    },
    {
      label: "Drivers",
      value: n(riders.approved),
      note: `${n(riders.total)} registered`,
      icon: "users",
      iconTone: "tertiary",
      noteTone: "neutral",
    },
    {
      label: "Driver applications to review",
      value: n(riders.pending_applications),
      note: riders.pending_applications ? "Waiting for you" : "All reviewed",
      icon: "shield",
      noteTone: riders.pending_applications ? "warning" : "success",
    },
    {
      label: "Driver commission due",
      value: formatPaise(riders.total_commission_due_paise),
      note: `${n(riders.dues_blocked)} drivers blocked for dues`,
      icon: "wallet",
      iconTone: "warning",
      noteTone: "neutral",
    },
    {
      label: "Blood donors",
      value: n(blood.total_donors),
      note: `${n(blood.available_donors)} available, ${n(blood.verified_donors)} verified`,
      icon: "users",
      iconTone: "primary",
      noteTone: "success",
    },
    {
      label: "Open blood requests",
      value: n(blood.requests_open + blood.requests_in_progress),
      note: `${n(blood.requests_fulfilled)} fulfilled this month`,
      icon: "asterisk",
      noteTone: "primary",
    },
    {
      label: "Donations this month",
      value: formatPaise(finance.donations_total_paise),
      note: `${n(finance.donations_captured_count)} payments`,
      icon: "currency",
      noteTone: "success",
    },
    {
      label: "Messages and complaints",
      value: n(support.contact_enquiries_open + support.complaints_open),
      note: `${n(support.contact_enquiries_open)} messages, ${n(support.complaints_open)} complaints open`,
      icon: "phone",
      noteTone: "neutral",
    },
  ]
}

/**
 * This month's ambulance requests per city, and alerts that have not been
 * delivered (all dates). Null when they cannot be loaded.
 */
export async function getAmbulanceFunnel() {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("admin_get_v2_funnel_metrics", {
    p_from_date: istMonthStart(new Date()).slice(0, 10),
  })
  if (error || !data) return null
  const metrics = data as unknown as FunnelMetrics
  return {
    cities: toCityFunnel(metrics.by_city),
    delivery: toDeliveryHealth(metrics.health_alerts),
  }
}

/** This month's donations and today's driver dues. Null when unavailable. */
export async function getFinanceTotals() {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("admin_get_dashboard_stats", {
    p_from_date: istMonthStart(new Date()),
  })
  if (error || !data) return null
  const { finance, riders } = data as unknown as Stats
  return {
    donationsPaise: finance.donations_total_paise,
    donationsCount: finance.donations_captured_count,
    commissionDuePaise: riders.total_commission_due_paise,
  }
}

/** Aid pipeline counts and the waiting urgent cases. Null when unavailable. */
export async function getAidOverview() {
  const [counts, urgent] = await Promise.all([
    countAidApplications(),
    listAidApplications({
      filter: "active",
      query: "",
      urgency: "urgent",
      page: 1,
    }),
  ])
  if (!counts || "error" in urgent) return null
  const statuses: StatusCount[] = [
    { label: "New", count: counts.new, tone: "primary" },
    {
      label: "Under verification",
      count: counts.verification,
      tone: "warning",
    },
    {
      label: "Committee review",
      count: counts.committee,
      tone: "tertiary",
    },
    { label: "Approved, to pay", count: counts.to_pay, tone: "success" },
  ]
  return { statuses, urgent: urgent.rows.slice(0, 5) }
}

/** Latest entries of the audit log, newest first. Null when unavailable. */
export async function listRecentActivity(): Promise<ActivityRow[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("audit_logs")
    .select(
      "id, action, actor_role, created_at, actor:profiles!audit_logs_actor_id_fkey(full_name)"
    )
    .order("created_at", { ascending: false })
    .limit(8)
  if (error) return null
  return data.map((row) => ({
    id: row.id,
    actor:
      row.actor?.full_name ||
      (row.actor_role === "admin" ? "An admin" : "System"),
    text: activityText(row.action),
    at: row.created_at,
  }))
}
