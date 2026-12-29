import type { RiderDocumentType } from "@workspace/shared/constants"

import type { AmbulanceCategory } from "@/features/booking/types"
import {
  type ApiResult,
  callFunction,
  callRpc,
  type ApiFailure,
  pgFailure,
  submitOnce,
} from "@/services/api"
import { supabase } from "@/services/supabase"

/**
 * Driver application (Phase 13): private documents, ambulance, display photos
 * and one submission that the NGO reviews on the website. Each upload is saved
 * on the server at once, so a driver can leave and finish later.
 */

export type KycType = Exclude<RiderDocumentType, "profile_photo">

export type ReviewStatus = "missing" | "pending" | "verified" | "rejected"

/** One thing the NGO checks. `id` is null until it is uploaded. */
export type ReviewItem = {
  id: string | null
  status: ReviewStatus
  reason: string | null
  uploadedAt: number | null
}

export type OwnAmbulance = {
  id: string
  registrationNumber: string
  model: string
  category: AmbulanceCategory
  facilityIds: string[]
  status: ReviewStatus
  reason: string | null
}

export type SubmittedApplication = {
  id: string
  status: "pending" | "approved" | "rejected" | "suspended"
  reason: string | null
  submittedAt: number
  reviewedAt: number | null
  phone: string
  emergencyPhone: string | null
  cityId: string | null
}

export type DriverApplication = {
  application: SubmittedApplication | null
  documents: Record<KycType, ReviewItem>
  portrait: ReviewItem
  ambulance: OwnAmbulance | null
  ambulancePhoto: ReviewItem
  ratePaisePerKm: number | null
  licenceNumber: string
  cities: { id: string; label: string }[]
  facilities: { id: string; label: string }[]
}

export const KYC_TYPES: KycType[] = [
  "driving_license",
  "aadhaar_or_id",
  "vehicle_rc",
  "vehicle_insurance",
  "ambulance_permit",
]

const MISSING: ReviewItem = {
  id: null,
  status: "missing",
  reason: null,
  uploadedAt: null,
}

/** Photos and vehicles use `approved`; documents use `verified`. */
const reviewStatus = (s: string): ReviewStatus =>
  s === "approved" || s === "verified"
    ? "verified"
    : s === "rejected" || s === "suspended"
      ? "rejected"
      : "pending"

const photoItem = (
  row: {
    id: string
    review_status: string
    rejection_reason: string | null
    created_at: string
  } | null
): ReviewItem =>
  row
    ? {
        id: row.id,
        status: reviewStatus(row.review_status),
        reason: row.rejection_reason,
        uploadedAt: Date.parse(row.created_at),
      }
    : MISSING

/** Everything the application screens need, straight from the server. */
export async function loadApplication(
  userId: string
): Promise<ApiResult<DriverApplication>> {
  const [rider, application, cities, facilities] = await Promise.all([
    supabase
      .from("riders")
      .select("id, rate_paise_per_km, driving_license_number")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("rider_applications")
      .select(
        "id, status, rejection_reason, created_at, reviewed_at, phone, emergency_contact_phone, city_id, driving_license_number"
      )
      .eq("user_id", userId)
      .eq("is_v2", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("service_cities")
      .select("id, label")
      .eq("is_active", true)
      .order("label"),
    supabase
      .from("ambulance_facilities")
      .select("id, label")
      .eq("is_active", true)
      .order("label"),
  ])
  const error =
    rider.error ?? application.error ?? cities.error ?? facilities.error
  if (error) return pgFailure(error)

  const documents = Object.fromEntries(
    KYC_TYPES.map((t) => [t, MISSING])
  ) as Record<KycType, ReviewItem>
  let portrait = MISSING
  let ambulance: OwnAmbulance | null = null
  let ambulancePhoto = MISSING

  if (rider.data) {
    const riderId = rider.data.id
    const [docs, face, vehicle] = await Promise.all([
      supabase
        .from("rider_documents")
        .select(
          "id, document_type, verification_status, rejection_reason, created_at"
        )
        .eq("rider_id", riderId)
        .order("created_at", { ascending: false }),
      supabase
        .from("driver_portraits")
        .select("id, review_status, rejection_reason, created_at")
        .eq("rider_id", riderId)
        .eq("is_current", true)
        .maybeSingle(),
      supabase
        .from("ambulances")
        .select(
          "id, registration_number, model, category, review_status, rejection_reason"
        )
        .eq("rider_id", riderId)
        .eq("is_primary", true)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])
    const failed = docs.error ?? face.error ?? vehicle.error
    if (failed) return pgFailure(failed)

    // Newest first, so the first of each type is the one that counts.
    for (const d of docs.data ?? []) {
      const type = d.document_type as KycType
      if (documents[type]?.status !== "missing") continue
      documents[type] = {
        id: d.id,
        status: reviewStatus(d.verification_status),
        reason: d.rejection_reason,
        uploadedAt: Date.parse(d.created_at),
      }
    }
    portrait = photoItem(face.data)

    if (vehicle.data) {
      const [photo, assigned] = await Promise.all([
        supabase
          .from("ambulance_photos")
          .select("id, review_status, rejection_reason, created_at")
          .eq("ambulance_id", vehicle.data.id)
          .eq("is_current", true)
          .maybeSingle(),
        supabase
          .from("ambulance_facility_assignments")
          .select("facility_id")
          .eq("ambulance_id", vehicle.data.id),
      ])
      const broken = photo.error ?? assigned.error
      if (broken) return pgFailure(broken)
      ambulancePhoto = photoItem(photo.data)
      ambulance = {
        id: vehicle.data.id,
        registrationNumber: vehicle.data.registration_number,
        model: vehicle.data.model,
        category: vehicle.data.category,
        facilityIds: (assigned.data ?? []).map((a) => a.facility_id),
        status: reviewStatus(vehicle.data.review_status),
        reason: vehicle.data.rejection_reason,
      }
    }
  }

  const a = application.data
  return {
    ok: true,
    data: {
      application: a
        ? {
            id: a.id,
            status: a.status,
            reason: a.rejection_reason,
            submittedAt: Date.parse(a.created_at),
            reviewedAt: a.reviewed_at ? Date.parse(a.reviewed_at) : null,
            phone: a.phone,
            emergencyPhone: a.emergency_contact_phone,
            cityId: a.city_id,
          }
        : null,
      documents,
      portrait,
      ambulance,
      ambulancePhoto,
      ratePaisePerKm: rider.data?.rate_paise_per_km ?? null,
      licenceNumber:
        rider.data?.driving_license_number ?? a?.driving_license_number ?? "",
      cities: cities.data ?? [],
      facilities: facilities.data ?? [],
    },
  }
}

// ---- Uploads -----------------------------------------------------------------

export type PickedFile = { uri: string; name: string; mimeType: string }

const MAX_BYTES = 5 * 1024 * 1024
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
}

const invalid = (message: string): ApiFailure => ({
  ok: false,
  code: "VALIDATION_ERROR",
  message,
})

async function readFile(file: PickedFile): Promise<ApiResult<ArrayBuffer>> {
  try {
    const bytes = await (await fetch(file.uri)).arrayBuffer()
    if (bytes.byteLength === 0) return invalid("This file is empty.")
    if (bytes.byteLength > MAX_BYTES) {
      return invalid("This file is over 5 MB. Please choose a smaller one.")
    }
    return { ok: true, data: bytes }
  } catch {
    return invalid("Couldn't open the file. Please choose it again.")
  }
}

/** Private document: only the driver and the NGO can open it. */
export async function uploadDocument(
  userId: string,
  type: KycType,
  file: PickedFile
): Promise<ApiResult<unknown>> {
  const bytes = await readFile(file)
  if (!bytes.ok) return bytes
  const path = `${userId}/${type}/${Date.now()}.${EXT[file.mimeType]}`
  const { error } = await supabase.storage
    .from("rider-documents")
    .upload(path, bytes.data, { contentType: file.mimeType })
  if (error) {
    return {
      ok: false,
      code: "UPLOAD_FAILED",
      message: "The upload did not finish. Check your internet and try again.",
    }
  }
  return callRpc<unknown>("register_rider_document", {
    p_document_type: type,
    p_storage_path: path,
    p_mime_type: file.mimeType,
    p_file_size_bytes: bytes.data.byteLength,
  })
}

/**
 * Multipart body built by hand: React Native's `{ uri }` form parts are not
 * supported by Expo's fetch.
 */
async function uploadPhoto(
  functionName: string,
  file: PickedFile,
  fields: Record<string, string> = {}
): Promise<ApiResult<unknown>> {
  const bytes = await readFile(file)
  if (!bytes.ok) return bytes
  const boundary = `dhairya-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
  const text = new TextEncoder()
  const head = text.encode(
    Object.entries(fields)
      .map(
        ([k, v]) =>
          `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`
      )
      .join("") +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="photo.${EXT[file.mimeType]}"\r\n` +
      `Content-Type: ${file.mimeType}\r\n\r\n`
  )
  const tail = text.encode(`\r\n--${boundary}--\r\n`)
  const body = new Uint8Array(
    head.length + bytes.data.byteLength + tail.length
  )
  body.set(head, 0)
  body.set(new Uint8Array(bytes.data), head.length)
  body.set(tail, head.length + bytes.data.byteLength)
  return callFunction<unknown>(functionName, body.buffer, undefined, {
    "Content-Type": `multipart/form-data; boundary=${boundary}`,
  })
}

export const uploadPortrait = (file: PickedFile) =>
  uploadPhoto("upload-driver-photo", file)

export const uploadAmbulancePhoto = (ambulanceId: string, file: PickedFile) =>
  uploadPhoto("upload-ambulance-photo", file, { ambulance_id: ambulanceId })

// ---- Ambulance and submission ------------------------------------------------

export type AmbulanceForm = {
  registrationNumber: string
  model: string
  category: AmbulanceCategory
  facilityIds: string[]
}

export const saveAmbulance = (form: AmbulanceForm, ambulanceId?: string) => {
  const args = {
    p_registration_number: form.registrationNumber.trim().toUpperCase(),
    p_model: form.model.trim(),
    p_category: form.category,
    p_facility_ids: form.facilityIds,
    p_is_primary: true,
    ...(ambulanceId ? { p_ambulance_id: ambulanceId } : {}),
  }
  return submitOnce(`ambulance:${JSON.stringify(args)}`, (key) =>
    callRpc<unknown>("register_ambulance", { ...args, p_idempotency_key: key })
  )
}

export type SubmitInput = {
  fullName: string
  /** 10-digit Indian mobile. */
  phone: string
  email: string | null
  emergencyPhone: string
  licenceNumber: string
  cityId: string
  ratePaisePerKm: number
}

/** Sends the whole application for NGO review. */
export function submitApplication(input: SubmitInput, a: DriverApplication) {
  const args = {
    p_profile: {
      full_name: input.fullName.trim(),
      phone: `+91${input.phone}`,
      ...(input.email ? { email: input.email } : {}),
      ...(input.emergencyPhone
        ? { emergency_contact_phone: `+91${input.emergencyPhone}` }
        : {}),
      driving_license_number: input.licenceNumber.trim().toUpperCase(),
    },
    p_city_id: input.cityId,
    p_ambulance_id: a.ambulance?.id,
    p_document_ids: Object.fromEntries(
      KYC_TYPES.map((t) => [t, a.documents[t].id])
    ),
    p_portrait_asset_id: a.portrait.id,
    p_ambulance_photo_id: a.ambulancePhoto.id,
    p_rate_paise_per_km: input.ratePaisePerKm,
    p_facility_ids: a.ambulance?.facilityIds ?? [],
  }
  return submitOnce(`application:${JSON.stringify(args)}`, (key) =>
    callRpc<unknown>("submit_driver_application", {
      ...args,
      p_idempotency_key: key,
    })
  )
}
