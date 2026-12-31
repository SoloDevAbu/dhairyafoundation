"use server"

import { revalidatePath } from "next/cache"
import {
  adminManageFacilitySchema,
  adminManageServiceCitySchema,
  type AdminManageFacilityInput,
  type AdminManageServiceCityInput,
} from "@workspace/shared"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

export type CoverageActionResult = { ok: true } | { error: string }

/** Create a service city, or change the given fields of an existing one. */
export async function saveServiceCity(
  input: AdminManageServiceCityInput
): Promise<CoverageActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminManageServiceCitySchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR"),
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_manage_service_city", {
    p_city_id: parsed.data.city_id ?? undefined,
    p_code: parsed.data.code ?? undefined,
    p_label: parsed.data.label ?? undefined,
    p_boundary_geojson: parsed.data.boundary_geojson ?? undefined,
    p_is_active: parsed.data.is_active ?? undefined,
    p_idempotency_key: parsed.data.idempotency_key ?? undefined,
  })
  if (error) {
    const code = parseRpcError(error)?.code
    if (code === "AMBIGUOUS_CITY") {
      return {
        error:
          "This area overlaps another active city. Use a smaller radius or a different boundary.",
      }
    }
    if (code === "CONFLICT") return { error: "This city code already exists." }
    return { error: getErrorMessage(code ?? "INTERNAL_ERROR") }
  }

  revalidatePath("/admin/service-cities")
  return { ok: true }
}

/** Add a facility to the catalogue, or change an existing one. */
export async function saveFacility(
  input: AdminManageFacilityInput
): Promise<CoverageActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminManageFacilitySchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR"),
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_manage_facility", {
    p_facility_id: parsed.data.facility_id ?? undefined,
    p_code: parsed.data.code ?? undefined,
    p_label: parsed.data.label ?? undefined,
    p_is_active: parsed.data.is_active ?? undefined,
    p_idempotency_key: parsed.data.idempotency_key ?? undefined,
  })
  if (error) {
    const code = parseRpcError(error)?.code
    if (code === "CONFLICT") {
      return { error: "A facility with this name or code already exists." }
    }
    return { error: getErrorMessage(code ?? "INTERNAL_ERROR") }
  }

  revalidatePath("/admin/facilities")
  return { ok: true }
}
