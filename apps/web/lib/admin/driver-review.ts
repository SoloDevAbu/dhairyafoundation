import "server-only"

import type { RiderDocumentType } from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

import {
  CATEGORY_LABELS,
  type DriverReview,
  type ReviewItem,
  type ReviewState,
} from "./driver-review-meta"
import { DOCUMENT_TYPE_LABELS } from "./rider-meta"

const URL_SECONDS = 5 * 60

const KYC_TYPES = [
  "driving_license",
  "aadhaar_or_id",
  "vehicle_rc",
  "vehicle_insurance",
  "ambulance_permit",
] as const satisfies readonly RiderDocumentType[]

const toState = (status: string | undefined): ReviewState =>
  status === "verified" || status === "approved"
    ? "approved"
    : status === "rejected"
      ? "rejected"
      : "pending"

/** The exact evidence a V2 application was submitted with. */
export async function getDriverReview(
  applicationId: string
): Promise<DriverReview | { error: true }> {
  const supabase = await createClient()
  const { data: app, error } = await supabase
    .from("rider_applications")
    .select(
      "rider_id, city_id, ambulance_id, portrait_asset_id, ambulance_photo_id, document_ids, rate_paise_per_km, ambulance_category"
    )
    .eq("id", applicationId)
    .single()
  if (
    error ||
    !app.rider_id ||
    !app.city_id ||
    !app.ambulance_id ||
    !app.portrait_asset_id ||
    !app.ambulance_photo_id
  ) {
    return { error: true }
  }

  const documentIds = app.document_ids as Record<string, string>
  const [docs, portrait, photo, ambulance, facilities, city, member, history] =
    await Promise.all([
      supabase
        .from("rider_documents")
        .select(
          "id, storage_path, mime_type, verification_status, rejection_reason"
        )
        .in("id", Object.values(documentIds)),
      supabase
        .from("driver_portraits")
        .select("storage_path, review_status, rejection_reason")
        .eq("id", app.portrait_asset_id)
        .single(),
      supabase
        .from("ambulance_photos")
        .select("storage_path, review_status, rejection_reason")
        .eq("id", app.ambulance_photo_id)
        .single(),
      supabase
        .from("ambulances")
        .select(
          "registration_number, model, category, review_status, rejection_reason"
        )
        .eq("id", app.ambulance_id)
        .single(),
      supabase
        .from("ambulance_facility_assignments")
        .select(
          "facility_id, verification_status, rejection_reason, facility:ambulance_facilities(label)"
        )
        .eq("ambulance_id", app.ambulance_id),
      supabase
        .from("service_cities")
        .select("label, is_active")
        .eq("id", app.city_id)
        .single(),
      supabase
        .from("driver_service_locations")
        .select("approval_status, rejection_reason")
        .eq("rider_id", app.rider_id)
        .eq("city_id", app.city_id)
        .maybeSingle(),
      supabase
        .from("driver_application_reviews")
        .select("review_round, decision, overall_reason, created_at")
        .eq("rider_id", app.rider_id)
        .order("review_round", { ascending: false }),
    ])
  if (
    docs.error ||
    portrait.error ||
    photo.error ||
    ambulance.error ||
    facilities.error ||
    city.error ||
    member.error
  ) {
    return { error: true }
  }

  const [docUrls, mediaUrls] = await Promise.all([
    supabase.storage.from("rider-documents").createSignedUrls(
      docs.data.map((d) => d.storage_path),
      URL_SECONDS
    ),
    supabase.storage
      .from("driver-display-media")
      .createSignedUrls(
        [portrait.data.storage_path, photo.data.storage_path],
        URL_SECONDS
      ),
  ])
  const urlOf = (list: typeof docUrls.data, path: string) =>
    list?.find((s) => s.path === path && !s.error)?.signedUrl ?? null

  const items: ReviewItem[] = KYC_TYPES.map((type) => {
    const doc = docs.data.find((d) => d.id === documentIds[type])
    return {
      key: `document:${type}`,
      group: "Documents",
      label: DOCUMENT_TYPE_LABELS[type],
      detail: null,
      state: toState(doc?.verification_status),
      reason: doc?.rejection_reason ?? null,
      file: {
        url: doc ? urlOf(docUrls.data, doc.storage_path) : null,
        isImage: doc?.mime_type.startsWith("image/") ?? false,
      },
    }
  })
  items.push(
    {
      key: "portrait",
      group: "Photos",
      label: "Driver photo",
      detail: "Users see this when they compare drivers.",
      state: toState(portrait.data.review_status),
      reason: portrait.data.rejection_reason,
      file: {
        url: urlOf(mediaUrls.data, portrait.data.storage_path),
        isImage: true,
      },
    },
    {
      key: "ambulance_photo",
      group: "Photos",
      label: "Ambulance photo",
      detail: "The number plate must match the RC.",
      state: toState(photo.data.review_status),
      reason: photo.data.rejection_reason,
      file: {
        url: urlOf(mediaUrls.data, photo.data.storage_path),
        isImage: true,
      },
    },
    {
      key: "ambulance",
      group: "Ambulance",
      label: `${CATEGORY_LABELS[ambulance.data.category]} · ${ambulance.data.model}`,
      detail: `Registration ${ambulance.data.registration_number}. Check the category and number.`,
      state: toState(ambulance.data.review_status),
      reason: ambulance.data.rejection_reason,
      file: null,
    }
  )
  for (const f of facilities.data) {
    items.push({
      key: `facility:${f.facility_id}`,
      group: "Ambulance",
      label: f.facility?.label ?? "Facility",
      detail: "Confirm this equipment is really in the ambulance.",
      state: toState(f.verification_status),
      reason: f.rejection_reason,
      file: null,
    })
  }
  items.push({
    key: "service_city",
    group: "Service city",
    label: city.data.label,
    detail: city.data.is_active
      ? "The driver gets every request with a pickup in this city."
      : "This city is inactive. Activate it before approving.",
    state: toState(member.data?.approval_status),
    reason: member.data?.rejection_reason ?? null,
    file: null,
  })

  return {
    items,
    category: ambulance.data.category,
    ratePaisePerKm: app.rate_paise_per_km,
    cityLabel: city.data.label,
    cityActive: city.data.is_active,
    model: ambulance.data.model,
    registrationNumber: ambulance.data.registration_number,
    history: (history.data ?? []).map((h) => ({
      round: h.review_round,
      decision: h.decision === "approved" ? "approved" : "rejected",
      reason: h.overall_reason,
      at: h.created_at,
    })),
  }
}
