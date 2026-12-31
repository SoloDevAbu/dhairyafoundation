import "server-only"

import { createClient } from "@/lib/supabase/server"

import type { FacilityRow, ServiceCityRow } from "./coverage-meta"

type Failed = { error: true }

/** Every service city with live driver, request and booking counts. */
export async function listServiceCities(): Promise<ServiceCityRow[] | Failed> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("service_cities")
    .select("id, code, label, is_active")
    .order("label")
  if (error) return { error: true }

  const now = new Date().toISOString()
  return Promise.all(
    data.map(async (city): Promise<ServiceCityRow> => {
      const drivers = () =>
        supabase
          .from("driver_service_locations")
          .select("id, rider:riders!inner(id)", { count: "exact", head: true })
          .eq("city_id", city.id)
          .eq("is_active", true)
          .eq("approval_status", "approved")
          .eq("rider.approval_status", "approved")
      const [approved, taking, open, upcoming] = await Promise.all([
        drivers(),
        drivers().eq("rider.requests_enabled", true),
        supabase
          .from("ambulance_requests")
          .select("id", { count: "exact", head: true })
          .eq("city_id", city.id)
          .eq("status", "collecting")
          .gt("expires_at", now),
        supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .eq("city_id", city.id)
          .eq("status", "confirmed"),
      ])
      return {
        id: city.id,
        code: city.code,
        label: city.label,
        active: city.is_active,
        approvedDrivers: approved.count ?? 0,
        takingRequests: taking.count ?? 0,
        openRequests: open.count ?? 0,
        upcomingBookings: upcoming.count ?? 0,
      }
    })
  )
}

/** Cities for filter menus. Empty when they cannot be loaded. */
export async function listCityOptions() {
  const supabase = await createClient()
  const { data } = await supabase
    .from("service_cities")
    .select("id, label")
    .order("label")
  return data ?? []
}

/** Facility catalogue with the number of ambulances verified for each. */
export async function listFacilities(): Promise<FacilityRow[] | Failed> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("ambulance_facilities")
    .select("id, code, label, is_active")
    .order("label")
  if (error) return { error: true }

  return Promise.all(
    data.map(async (f): Promise<FacilityRow> => {
      const { count } = await supabase
        .from("ambulance_facility_assignments")
        .select("id", { count: "exact", head: true })
        .eq("facility_id", f.id)
        .eq("verification_status", "verified")
      return {
        id: f.id,
        code: f.code,
        label: f.label,
        active: f.is_active,
        verifiedAmbulances: count ?? 0,
      }
    })
  )
}
