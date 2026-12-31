import "server-only"

import { CSR_COLUMNS, toCsrRequest, type CsrRequest } from "@/lib/csr-requests"
import { createClient } from "@/lib/supabase/server"

/** The latest 1,000 company requests, newest first. */
export async function listCsrRequests(): Promise<
  CsrRequest[] | { error: true }
> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("csr_requests")
    .select(CSR_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(1000)
  return error ? { error: true } : data.map(toCsrRequest)
}

/** One request by its number, e.g. "CSR-1001". Null when there is none. */
export async function getCsrRequest(
  reference: string
): Promise<CsrRequest | null | { error: true }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("csr_requests")
    .select(CSR_COLUMNS)
    .eq("reference", reference)
    .maybeSingle()
  if (error) return { error: true }
  return data ? toCsrRequest(data) : null
}

/** Companies nobody has called yet, for the sidebar badge. */
export async function countNewCsrRequests(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("csr_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "new")
  return error ? null : (count ?? 0)
}
