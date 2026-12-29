import "server-only"

import { createClient } from "@/lib/supabase/server"

import {
  activityTitle,
  auditChanges,
  auditHref,
  auditReason,
  type AuditFilter,
  type AuditRow,
} from "./audit-meta"
import { istDay } from "./ist-day"
import type { Paged } from "./riders"
import { cleanSearch } from "./users"

const PAGE_SIZE = 25

/** One page of the audit log, newest first. Dates are India days, inclusive. */
export async function listAuditLogs(options: {
  type: AuditFilter
  /** Part of the admin's name. */
  query: string
  from?: string
  to?: string
  page: number
}): Promise<Paged<AuditRow> | { error: true }> {
  const supabase = await createClient()
  const start = (options.page - 1) * PAGE_SIZE
  const name = cleanSearch(options.query)
  const columns =
    "id, action, actor_role, entity_type, entity_id, before_state, after_state, reason, created_at"

  let request = supabase
    .from("audit_logs")
    .select(
      // A name search must drop rows without a matching person.
      name
        ? (`${columns}, actor:profiles!audit_logs_actor_id_fkey!inner(full_name)` as const)
        : (`${columns}, actor:profiles!audit_logs_actor_id_fkey(full_name)` as const),
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + PAGE_SIZE - 1)
  if (name) request = request.ilike("actor.full_name", `%${name}%`)
  if (options.type)
    request =
      "action" in options.type
        ? request.eq("action", options.type.action)
        : request.in("entity_type", options.type.entities)
  const from = istDay(options.from)
  const to = istDay(options.to)
  if (from) request = request.gte("created_at", from.from)
  if (to) request = request.lt("created_at", to.to)

  const { data, error, count } = await request
  if (error) return { error: true }
  return {
    rows: data.map((row) => ({
      id: row.id,
      actor:
        row.actor?.full_name ||
        (row.actor_role === "admin" ? "An admin" : "System"),
      title: activityTitle(row.action),
      reason: auditReason(row.reason),
      at: row.created_at,
      href: auditHref(row.entity_type, row.entity_id),
      changes: auditChanges(row.before_state, row.after_state),
    })),
    total: count ?? data.length,
    page: options.page,
    pageSize: PAGE_SIZE,
  }
}
