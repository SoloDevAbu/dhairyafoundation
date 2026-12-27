import {
  assertEquals,
  assertExists,
  assertNotEquals,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface TestEnv {
  apiUrl: string;
  functionsUrl: string;
  anonKey: string;
  serviceRoleKey: string;
}

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
};

function resolveTestEnv(): TestEnv {
  const apiUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const functionsUrl =
    Deno.env.get("SUPABASE_FUNCTIONS_URL")?.trim() || `${apiUrl}/functions/v1`;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim() ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ??
    "";

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY in test environment.",
    );
  }

  return { apiUrl, functionsUrl, anonKey, serviceRoleKey };
}

interface UserSession {
  id: string;
  accessToken: string;
  client: SupabaseClient;
}

async function createUserSession(
  env: TestEnv,
  adminClient: SupabaseClient,
  opts: { email: string; fullName: string; role?: "user" | "admin" },
): Promise<UserSession> {
  const password = "TestPassword!2026";
  const { data: created, error: createErr } = await adminClient.auth.admin
    .createUser({
      email: opts.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: opts.fullName },
    });
  if (createErr || !created.user) {
    throw new Error(`Failed to create user ${opts.email}: ${createErr?.message}`);
  }

  if (opts.role === "admin") {
    const { error: updateErr } = await adminClient
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", created.user.id);
    if (updateErr) {
      throw new Error(`Failed to promote admin: ${updateErr.message}`);
    }
  }

  const authClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
  const { data: signInData, error: signInErr } = await authClient.auth
    .signInWithPassword({
      email: opts.email,
      password,
    });
  if (signInErr || !signInData.session) {
    throw new Error(`Failed to sign in ${opts.email}: ${signInErr?.message}`);
  }

  const client = createClient(env.apiUrl, env.anonKey, {
    ...CLIENT_OPTIONS,
    global: {
      headers: {
        Authorization: `Bearer ${signInData.session.access_token}`,
      },
    },
  });

  return {
    id: created.user.id,
    accessToken: signInData.session.access_token,
    client,
  };
}

// Valid minimal JPEG and PNG byte payloads for upload validation tests
const MINIMAL_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0xff, 0xd9,
]);

const MINIMAL_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

function buildMultipartRequest(
  fileBytes: Uint8Array,
  filename: string,
  mimeType: string,
  extraFields?: Record<string, string>,
): FormData {
  const form = new FormData();
  const blob = new Blob([fileBytes.slice().buffer], { type: mimeType });
  form.append("file", blob, filename);
  if (extraFields) {
    for (const [key, val] of Object.entries(extraFields)) {
      form.append(key, val);
    }
  }
  return form;
}

function randomIndianPhone(): string {
  const suffix = Math.floor(10000000 + Math.random() * 89999999);
  return `+9198${suffix}`;
}

Deno.test("Phase 13 E2E: Driver Registration, Display Media Moderation, Review & V2 Eligibility (13.1–13.3)", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(
    env.apiUrl,
    env.serviceRoleKey,
    CLIENT_OPTIONS,
  );
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);

  const runSuffix = crypto.randomUUID().slice(0, 8).toLowerCase();
  const createdUserIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdStorageCleanup: Array<{ bucket: string; path: string }> = [];

  try {
    const driverA = await createUserSession(env, adminClient, {
      email: `p13-drivera-${runSuffix}@example.test`,
      fullName: "Phase13 Driver A",
    });
    createdUserIds.push(driverA.id);

    const driverB = await createUserSession(env, adminClient, {
      email: `p13-driverb-${runSuffix}@example.test`,
      fullName: "Phase13 Driver B",
    });
    createdUserIds.push(driverB.id);

    const adminUser = await createUserSession(env, adminClient, {
      email: `p13-admin-${runSuffix}@example.test`,
      fullName: "Phase13 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    const adminApplicant = await createUserSession(env, adminClient, {
      email: `p13-adminapp-${runSuffix}@example.test`,
      fullName: "Phase13 Admin Applicant",
      role: "admin",
    });
    createdUserIds.push(adminApplicant.id);

    // Fetch Pune & Mumbai city IDs and facility IDs
    const { data: citiesRes } = await driverA.client.rpc("list_service_cities");
    const cityMap = new Map(
      (citiesRes.items as Array<{ id: string; code: string }>).map((c) => [
        c.code,
        c.id,
      ]),
    );
    const puneId = cityMap.get("pune");
    const mumbaiId = cityMap.get("mumbai");
    assertExists(puneId);
    assertExists(mumbaiId);

    const { data: facRes } = await driverA.client.rpc("list_facilities");
    const facMap = new Map(
      (facRes.items as Array<{ id: string; code: string }>).map((f) => [
        f.code,
        f.id,
      ]),
    );
    const oxygenId = facMap.get("oxygen");
    const stretcherId = facMap.get("stretcher");
    assertExists(oxygenId);
    assertExists(stretcherId);

    // Shared state across steps for driverA
    let driverARiderId = "";
    let driverAAmbulanceId = "";
    const kycDocIds: Record<string, string> = {};
    let kycProfilePhotoDocId = "";
    let portraitV1Id = "";
    let portraitV1Path = "";
    let portraitV2Id = "";
    let portraitV2Path = "";
    let ambPhotoV1Id = "";
    let ambPhotoV2Id = "";
    let round1AppId = "";
    let round2AppId = "";

    await t.step(
      "13.1a Private KYC registration with owned pending identity & rejection of wrong-owner/bad-MIME/oversized uploads",
      async () => {
        const { data: identity, error: idErr } = await driverA.client.rpc(
          "ensure_pending_rider_identity",
        );
        assertEquals(idErr, null);
        driverARiderId = identity.rider_id as string;
        createdRiderIds.push(driverARiderId);

        // Wrong-owner path rejected
        const { error: wrongOwnerDocErr } = await driverA.client.rpc(
          "register_rider_document",
          {
            p_document_type: "driving_license",
            p_storage_path: `${driverB.id}/driving_license/forged.pdf`,
            p_mime_type: "application/pdf",
            p_file_size_bytes: 1024,
          },
        );
        assertExists(wrongOwnerDocErr);
        assertStringIncludes(wrongOwnerDocErr.message, "[FORBIDDEN]");

        // Register all 5 required KYC documents + a private profile_photo scan (to prove KYC scans never qualify as display portraits)
        const requiredTypes = [
          "driving_license",
          "aadhaar_or_id",
          "vehicle_rc",
          "vehicle_insurance",
          "ambulance_permit",
        ] as const;

        for (const docType of requiredTypes) {
          const storagePath = `${driverA.id}/${docType}/${runSuffix}-${docType}.pdf`;
          // Upload real synthetic PDF bytes into private rider-documents bucket
          const pdfBytes = new TextEncoder().encode(`%PDF-1.4 synthetic ${docType}`);
          const { error: stUploadErr } = await driverA.client.storage
            .from("rider-documents")
            .upload(storagePath, pdfBytes, { contentType: "application/pdf" });
          assertEquals(stUploadErr, null);
          createdStorageCleanup.push({ bucket: "rider-documents", path: storagePath });

          const { data: docRow, error: docErr } = await driverA.client.rpc(
            "register_rider_document",
            {
              p_document_type: docType,
              p_storage_path: storagePath,
              p_mime_type: "application/pdf",
              p_file_size_bytes: pdfBytes.byteLength,
            },
          );
          assertEquals(docErr, null);
          assertEquals(docRow.verification_status, "pending");
          kycDocIds[docType] = docRow.id as string;
        }

        // Also register a private `profile_photo` KYC scan in rider-documents
        const privPhotoPath = `${driverA.id}/profile_photo/${runSuffix}-kyc.jpg`;
        const { data: privPhotoDoc, error: privPhotoErr } = await driverA.client.rpc(
          "register_rider_document",
          {
            p_document_type: "profile_photo",
            p_storage_path: privPhotoPath,
            p_mime_type: "image/jpeg",
            p_file_size_bytes: MINIMAL_JPEG_BYTES.byteLength,
          },
        );
        assertEquals(privPhotoErr, null);
        kycProfilePhotoDocId = privPhotoDoc.id as string;

        // Register primary ambulance for driverA
        const { data: ambRes, error: ambErr } = await driverA.client.rpc(
          "register_ambulance",
          {
            p_registration_number: `MH12P13${runSuffix.slice(0, 3).toUpperCase()}`,
            p_model: "Force Traveller",
            p_category: "medium",
            p_facility_ids: [oxygenId, stretcherId],
          },
        );
        assertEquals(ambErr, null);
        driverAAmbulanceId = ambRes.ambulance.id as string;
      },
    );

    await t.step(
      "13.1b Display portrait & ambulance photo Edge uploads validate auth, ownership, MIME, magic bytes, size, versioning & KYC isolation",
      async () => {
        // Unauthenticated upload-driver-photo -> 401 AUTH_REQUIRED
        const unauthRes = await fetch(
          `${env.functionsUrl}/upload-driver-photo`,
          {
            method: "POST",
            headers: { Apikey: env.anonKey },
            body: buildMultipartRequest(MINIMAL_PNG_BYTES, "p.png", "image/png"),
          },
        );
        assertEquals(unauthRes.status, 401);
        const unauthBody = await unauthRes.json();
        assertEquals(unauthBody.error.code, "AUTH_REQUIRED");

        // Unsupported MIME (application/pdf) -> 400 VALIDATION_ERROR
        const pdfPortraitRes = await fetch(
          `${env.functionsUrl}/upload-driver-photo`,
          {
            method: "POST",
            headers: {
              Apikey: env.anonKey,
              Authorization: `Bearer ${driverA.accessToken}`,
            },
            body: buildMultipartRequest(
              new TextEncoder().encode("%PDF-1.4"),
              "portrait.pdf",
              "application/pdf",
            ),
          },
        );
        assertEquals(pdfPortraitRes.status, 400);
        const pdfPortraitBody = await pdfPortraitRes.json();
        assertEquals(pdfPortraitBody.error.code, "VALIDATION_ERROR");

        // Spoofed Content-Type (plain text labeled image/jpeg) -> 400 VALIDATION_ERROR
        const spoofedRes = await fetch(
          `${env.functionsUrl}/upload-driver-photo`,
          {
            method: "POST",
            headers: {
              Apikey: env.anonKey,
              Authorization: `Bearer ${driverA.accessToken}`,
            },
            body: buildMultipartRequest(
              new TextEncoder().encode("not-really-a-jpeg"),
              "spoof.jpg",
              "image/jpeg",
            ),
          },
        );
        assertEquals(spoofedRes.status, 400);
        const spoofedBody = await spoofedRes.json();
        assertEquals(spoofedBody.error.code, "VALIDATION_ERROR");

        // Oversized (> 5 MB) -> 400 VALIDATION_ERROR
        const oversizedBytes = new Uint8Array(5 * 1024 * 1024 + 10);
        oversizedBytes.set(MINIMAL_JPEG_BYTES, 0);
        const bigRes = await fetch(`${env.functionsUrl}/upload-driver-photo`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${driverA.accessToken}`,
          },
          body: buildMultipartRequest(oversizedBytes, "big.jpg", "image/jpeg"),
        });
        assertEquals(bigRes.status, 400);
        const bigBody = await bigRes.json();
        assertEquals(bigBody.error.code, "VALIDATION_ERROR");

        // Wrong-owner path on direct register_driver_portrait_upload -> FORBIDDEN
        const { error: wrongPortraitRpcErr } = await driverA.client.rpc(
          "register_driver_portrait_upload",
          {
            p_storage_path: `${driverB.id}/driver-portrait/hijack.png`,
            p_mime_type: "image/png",
            p_file_size_bytes: 512,
          },
        );
        assertExists(wrongPortraitRpcErr);
        assertStringIncludes(wrongPortraitRpcErr.message, "[FORBIDDEN]");

        // Valid portrait upload v1 -> 201
        const p1Res = await fetch(`${env.functionsUrl}/upload-driver-photo`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${driverA.accessToken}`,
          },
          body: buildMultipartRequest(
            MINIMAL_PNG_BYTES,
            "portrait-v1.png",
            "image/png",
          ),
        });
        assertEquals(p1Res.status, 201);
        const p1Body = await p1Res.json();
        assertEquals(p1Body.ok, true);
        assertEquals(p1Body.data.storage_bucket, "driver-display-media");
        assertEquals(p1Body.data.asset.version, 1);
        assertEquals(p1Body.data.asset.review_status, "pending");
        assertEquals(p1Body.data.asset.is_current, true);
        portraitV1Id = p1Body.data.asset.id as string;
        portraitV1Path = p1Body.data.asset.storage_path as string;
        createdStorageCleanup.push({
          bucket: "driver-display-media",
          path: portraitV1Path,
        });

        // Wrong-owner ambulance photo upload by driverB -> 403 FORBIDDEN
        const wrongOwnerAmbRes = await fetch(
          `${env.functionsUrl}/upload-ambulance-photo`,
          {
            method: "POST",
            headers: {
              Apikey: env.anonKey,
              Authorization: `Bearer ${driverB.accessToken}`,
            },
            body: buildMultipartRequest(
              MINIMAL_JPEG_BYTES,
              "amb.jpg",
              "image/jpeg",
              { ambulance_id: driverAAmbulanceId },
            ),
          },
        );
        assertEquals(wrongOwnerAmbRes.status, 403);
        const wrongOwnerAmbBody = await wrongOwnerAmbRes.json();
        assertEquals(wrongOwnerAmbBody.error.code, "FORBIDDEN");

        // Valid ambulance photo upload v1 -> 201
        const a1Res = await fetch(
          `${env.functionsUrl}/upload-ambulance-photo`,
          {
            method: "POST",
            headers: {
              Apikey: env.anonKey,
              Authorization: `Bearer ${driverA.accessToken}`,
            },
            body: buildMultipartRequest(
              MINIMAL_JPEG_BYTES,
              "amb-v1.jpg",
              "image/jpeg",
              { ambulance_id: driverAAmbulanceId },
            ),
          },
        );
        assertEquals(a1Res.status, 201);
        const a1Body = await a1Res.json();
        assertEquals(a1Body.ok, true);
        assertEquals(a1Body.data.asset.version, 1);
        assertEquals(a1Body.data.asset.is_current, true);
        ambPhotoV1Id = a1Body.data.asset.id as string;
        createdStorageCleanup.push({
          bucket: "driver-display-media",
          path: a1Body.data.asset.storage_path as string,
        });

        // Display bucket signed URL isolation:
        // 1) Signed URL for driver-display-media object fetches cleanly
        const { data: signedDisplay, error: signErr } = await adminClient.storage
          .from("driver-display-media")
          .createSignedUrl(portraitV1Path, 60);
        assertEquals(signErr, null);
        assertExists(signedDisplay?.signedUrl);
        const displayFetch = await fetch(signedDisplay.signedUrl);
        assertEquals(displayFetch.status, 200);
        await displayFetch.body?.cancel();

        // 2) Signed URL for display media CANNOT access KYC object in rider-documents;
        //    and driverB / anon cannot download driverA's KYC object or display object
        const kycPath = `${driverA.id}/driving_license/${runSuffix}-driving_license.pdf`;
        const { error: crossBucketSignErr } = await adminClient.storage
          .from("driver-display-media")
          .createSignedUrl(kycPath, 60);
        assertExists(crossBucketSignErr);

        const { data: driverBKycRead, error: driverBKycErr } =
          await driverB.client.storage.from("rider-documents").download(kycPath);
        assertEquals(driverBKycRead, null);
        assertExists(driverBKycErr);

        const { data: anonDisplayRead, error: anonDisplayErr } =
          await anonClient.storage
            .from("driver-display-media")
            .download(portraitV1Path);
        assertEquals(anonDisplayRead, null);
        assertExists(anonDisplayErr);
      },
    );

    await t.step(
      "13.2a submit_driver_application enforces all 5 KYC docs, separate display portrait, and rejects private KYC scans as display portraits",
      async () => {
        const baseProfile = {
          full_name: "Phase13 Driver A",
          phone: randomIndianPhone(),
          email: `p13-drivera-${runSuffix}@example.test`,
          driving_license_number: `DL-P13-${runSuffix.toUpperCase()}`,
        };

        // Missing one KYC document fails
        const { error: missingDocErr } = await driverA.client.rpc(
          "submit_driver_application",
          {
            p_profile: baseProfile,
            p_city_id: puneId,
            p_ambulance_id: driverAAmbulanceId,
            p_document_ids: {
              driving_license: kycDocIds.driving_license,
              aadhaar_or_id: kycDocIds.aadhaar_or_id,
              vehicle_rc: kycDocIds.vehicle_rc,
              vehicle_insurance: kycDocIds.vehicle_insurance,
            },
            p_portrait_asset_id: portraitV1Id,
            p_ambulance_photo_id: ambPhotoV1Id,
            p_rate_paise_per_km: 2000,
          },
        );
        assertExists(missingDocErr);
        assertStringIncludes(missingDocErr.message, "[VALIDATION_ERROR]");

        // Passing private `profile_photo` KYC scan as `p_portrait_asset_id` fails!
        const { error: kycAsPortraitErr } = await driverA.client.rpc(
          "submit_driver_application",
          {
            p_profile: baseProfile,
            p_city_id: puneId,
            p_ambulance_id: driverAAmbulanceId,
            p_document_ids: kycDocIds,
            p_portrait_asset_id: kycProfilePhotoDocId,
            p_ambulance_photo_id: ambPhotoV1Id,
            p_rate_paise_per_km: 2000,
          },
        );
        assertExists(kycAsPortraitErr);
        assertStringIncludes(kycAsPortraitErr.message, "[VALIDATION_ERROR]");

        // Valid Round 1 submission succeeds and keeps requests_enabled = false
        const idemKey = crypto.randomUUID();
        const { data: subRes, error: subErr } = await driverA.client.rpc(
          "submit_driver_application",
          {
            p_profile: baseProfile,
            p_city_id: puneId,
            p_ambulance_id: driverAAmbulanceId,
            p_document_ids: kycDocIds,
            p_portrait_asset_id: portraitV1Id,
            p_ambulance_photo_id: ambPhotoV1Id,
            p_rate_paise_per_km: 2000,
            p_idempotency_key: idemKey,
          },
        );
        assertEquals(subErr, null);
        assertEquals(subRes.application.status, "pending");
        assertEquals(subRes.application.is_v2, true);
        assertEquals(subRes.rider.requests_enabled, false);
        assertEquals(subRes.rider.rate_paise_per_km, 2000);
        round1AppId = subRes.application.id as string;

        // Idempotent replay returns identical application; mismatched payload raises IDEMPOTENCY_CONFLICT
        const { data: replayRes, error: replayErr } = await driverA.client.rpc(
          "submit_driver_application",
          {
            p_profile: baseProfile,
            p_city_id: puneId,
            p_ambulance_id: driverAAmbulanceId,
            p_document_ids: kycDocIds,
            p_portrait_asset_id: portraitV1Id,
            p_ambulance_photo_id: ambPhotoV1Id,
            p_rate_paise_per_km: 2000,
            p_idempotency_key: idemKey,
          },
        );
        assertEquals(replayErr, null);
        assertEquals(replayRes.application.id, round1AppId);

        const { error: idemConflictErr } = await driverA.client.rpc(
          "submit_driver_application",
          {
            p_profile: baseProfile,
            p_city_id: puneId,
            p_ambulance_id: driverAAmbulanceId,
            p_document_ids: kycDocIds,
            p_portrait_asset_id: portraitV1Id,
            p_ambulance_photo_id: ambPhotoV1Id,
            p_rate_paise_per_km: 2500,
            p_idempotency_key: idemKey,
          },
        );
        assertExists(idemConflictErr);
        assertStringIncludes(idemConflictErr.message, "[IDEMPOTENCY_CONFLICT]");
      },
    );

    await t.step(
      "13.2b admin_review_driver blocks self-approval & incomplete approval, records granular rejections, and preserves prior history on resubmission",
      async () => {
        // Non-admin cannot review
        const { error: nonAdminErr } = await driverB.client.rpc(
          "admin_review_driver",
          {
            p_application_id: round1AppId,
            p_decisions: { application_decision: "approved" },
          },
        );
        assertExists(nonAdminErr);
        assertStringIncludes(nonAdminErr.message, "[FORBIDDEN]");

        // Incomplete review (trying to approve without verifying all 5 KYC docs, assets, vehicle, facilities, city) fails
        const { error: incompleteErr } = await adminUser.client.rpc(
          "admin_review_driver",
          {
            p_application_id: round1AppId,
            p_decisions: {
              application_decision: "approved",
              documents: {
                driving_license: { status: "verified" },
              },
            },
          },
        );
        assertExists(incompleteErr);
        assertStringIncludes(incompleteErr.message, "[VALIDATION_ERROR]");

        // Rejecting without any reason fails
        const { error: noReasonErr } = await adminUser.client.rpc(
          "admin_review_driver",
          {
            p_application_id: round1AppId,
            p_decisions: { application_decision: "rejected" },
            p_reason: " ",
          },
        );
        assertExists(noReasonErr);
        assertStringIncludes(noReasonErr.message, "[VALIDATION_ERROR]");

        // Round 1 partial rejection: verify 4 docs + portrait + ambulance + facilities + city, reject vehicle_rc + ambulance_photo
        const { data: rejRes, error: rejErr } = await adminUser.client.rpc(
          "admin_review_driver",
          {
            p_application_id: round1AppId,
            p_decisions: {
              application_decision: "rejected",
              documents: {
                driving_license: { status: "verified" },
                aadhaar_or_id: { status: "verified" },
                vehicle_rc: {
                  status: "rejected",
                  reason: "Vehicle RC expiry date is illegible",
                },
                vehicle_insurance: { status: "verified" },
                ambulance_permit: { status: "verified" },
              },
              portrait: { status: "approved" },
              ambulance_photo: {
                status: "rejected",
                reason: "Number plate not visible in vehicle photo",
              },
              ambulance: { status: "approved" },
              facilities: {
                [oxygenId]: { status: "verified" },
                [stretcherId]: { status: "verified" },
              },
              service_city: { status: "approved" },
            },
          },
        );
        assertEquals(rejErr, null);
        assertEquals(rejRes.application.status, "rejected");
        assertStringIncludes(
          rejRes.application.rejection_reason as string,
          "Vehicle RC expiry date is illegible",
        );
        assertEquals(rejRes.rider.approval_status, "rejected");
        assertEquals(rejRes.rider.requests_enabled, false);
        assertEquals(rejRes.review.review_round, 1);
        assertExists(rejRes.audit_log_id);

        // Resubmitting without replacing rejected vehicle_rc or ambulance_photo fails
        const baseProfile = {
          full_name: "Phase13 Driver A",
          phone: randomIndianPhone(),
          driving_license_number: `DL-P13-${runSuffix.toUpperCase()}`,
        };
        const { error: unfixedResubmitErr } = await driverA.client.rpc(
          "submit_driver_application",
          {
            p_profile: baseProfile,
            p_city_id: puneId,
            p_ambulance_id: driverAAmbulanceId,
            p_document_ids: kycDocIds,
            p_portrait_asset_id: portraitV1Id,
            p_ambulance_photo_id: ambPhotoV1Id,
            p_rate_paise_per_km: 2000,
          },
        );
        assertExists(unfixedResubmitErr);
        assertStringIncludes(unfixedResubmitErr.message, "[VALIDATION_ERROR]");

        // Upload replacement vehicle_rc + replacement ambulance_photo (v2)
        const rcV2Path = `${driverA.id}/vehicle_rc/${runSuffix}-rc-v2.pdf`;
        const { data: rcV2Doc, error: rcV2Err } = await driverA.client.rpc(
          "register_rider_document",
          {
            p_document_type: "vehicle_rc",
            p_storage_path: rcV2Path,
            p_mime_type: "application/pdf",
            p_file_size_bytes: 2048,
          },
        );
        assertEquals(rcV2Err, null);
        kycDocIds.vehicle_rc = rcV2Doc.id as string;

        const a2Res = await fetch(
          `${env.functionsUrl}/upload-ambulance-photo`,
          {
            method: "POST",
            headers: {
              Apikey: env.anonKey,
              Authorization: `Bearer ${driverA.accessToken}`,
            },
            body: buildMultipartRequest(
              MINIMAL_JPEG_BYTES,
              "amb-v2.jpg",
              "image/jpeg",
              { ambulance_id: driverAAmbulanceId },
            ),
          },
        );
        assertEquals(a2Res.status, 201);
        const a2Body = await a2Res.json();
        assertEquals(a2Body.data.asset.version, 2);
        assertEquals(a2Body.data.asset.is_current, true);
        ambPhotoV2Id = a2Body.data.asset.id as string;
        createdStorageCleanup.push({
          bucket: "driver-display-media",
          path: a2Body.data.asset.storage_path as string,
        });

        // Verify v1 ambulance photo history was preserved with 'rejected' status & is_current = false
        const { data: ambV1Check } = await driverA.client
          .from("ambulance_photos")
          .select("version, is_current, review_status, rejection_reason, superseded_by_id")
          .eq("id", ambPhotoV1Id)
          .single();
        assertEquals(ambV1Check?.version, 1);
        assertEquals(ambV1Check?.is_current, false);
        assertEquals(ambV1Check?.review_status, "rejected");
        assertEquals(ambV1Check?.superseded_by_id, ambPhotoV2Id);

        // Resubmit Round 2 application
        const { data: round2Sub, error: round2SubErr } =
          await driverA.client.rpc("submit_driver_application", {
            p_profile: baseProfile,
            p_city_id: puneId,
            p_ambulance_id: driverAAmbulanceId,
            p_document_ids: kycDocIds,
            p_portrait_asset_id: portraitV1Id,
            p_ambulance_photo_id: ambPhotoV2Id,
            p_rate_paise_per_km: 2100,
          });
        assertEquals(round2SubErr, null);
        round2AppId = round2Sub.application.id as string;
        assertEquals(round2Sub.application.previous_application_id, round1AppId);

        // Round 2 admin approval verifying the newly replaced items
        const { data: appRes, error: appErr } = await adminUser.client.rpc(
          "admin_review_driver",
          {
            p_application_id: round2AppId,
            p_decisions: {
              application_decision: "approved",
              documents: {
                vehicle_rc: { status: "verified" },
              },
              ambulance_photo: { status: "approved" },
            },
          },
        );
        assertEquals(appErr, null);
        assertEquals(appRes.application.status, "approved");
        assertEquals(appRes.rider.approval_status, "approved");
        assertEquals(appRes.rider.approved_portrait_id, portraitV1Id);
        assertEquals(appRes.rider.requests_enabled, false);
        assertEquals(appRes.review.review_round, 2);

        // Verify both review rounds are preserved in driver_application_reviews
        const { data: reviewHistory } = await driverA.client
          .from("driver_application_reviews")
          .select("review_round, decision, application_id")
          .eq("rider_id", driverARiderId)
          .order("review_round", { ascending: true });
        assertEquals(reviewHistory?.length, 2);
        assertEquals(reviewHistory?.[0]?.review_round, 1);
        assertEquals(reviewHistory?.[0]?.decision, "rejected");
        assertEquals(reviewHistory?.[1]?.review_round, 2);
        assertEquals(reviewHistory?.[1]?.decision, "approved");

        // Self-approval test: an admin who submits their own application CANNOT approve it
        const { data: adminIdRes } = await adminApplicant.client.rpc(
          "ensure_pending_rider_identity",
        );
        createdRiderIds.push(adminIdRes.rider_id as string);

        const adminDocs: Record<string, string> = {};
        for (const dt of [
          "driving_license",
          "aadhaar_or_id",
          "vehicle_rc",
          "vehicle_insurance",
          "ambulance_permit",
        ] as const) {
          const { data: d } = await adminApplicant.client.rpc(
            "register_rider_document",
            {
              p_document_type: dt,
              p_storage_path: `${adminApplicant.id}/${dt}/${runSuffix}.pdf`,
              p_mime_type: "application/pdf",
              p_file_size_bytes: 1024,
            },
          );
          adminDocs[dt] = d.id as string;
        }
        const { data: adminAmb } = await adminApplicant.client.rpc(
          "register_ambulance",
          {
            p_registration_number: `MH12AD${runSuffix.slice(0, 4).toUpperCase()}`,
            p_model: "Tata Winger",
            p_category: "basic",
            p_facility_ids: [stretcherId],
          },
        );
        const adminPRes = await fetch(
          `${env.functionsUrl}/upload-driver-photo`,
          {
            method: "POST",
            headers: {
              Apikey: env.anonKey,
              Authorization: `Bearer ${adminApplicant.accessToken}`,
            },
            body: buildMultipartRequest(MINIMAL_PNG_BYTES, "ap.png", "image/png"),
          },
        );
        const adminPBody = await adminPRes.json();
        createdStorageCleanup.push({
          bucket: "driver-display-media",
          path: adminPBody.data.asset.storage_path as string,
        });
        const adminARes = await fetch(
          `${env.functionsUrl}/upload-ambulance-photo`,
          {
            method: "POST",
            headers: {
              Apikey: env.anonKey,
              Authorization: `Bearer ${adminApplicant.accessToken}`,
            },
            body: buildMultipartRequest(
              MINIMAL_JPEG_BYTES,
              "aa.jpg",
              "image/jpeg",
              { ambulance_id: adminAmb.ambulance.id as string },
            ),
          },
        );
        const adminABody = await adminARes.json();
        createdStorageCleanup.push({
          bucket: "driver-display-media",
          path: adminABody.data.asset.storage_path as string,
        });
        const { data: selfSub } = await adminApplicant.client.rpc(
          "submit_driver_application",
          {
            p_profile: {
              full_name: "Admin Applicant",
              phone: randomIndianPhone(),
            },
            p_city_id: puneId,
            p_ambulance_id: adminAmb.ambulance.id,
            p_document_ids: adminDocs,
            p_portrait_asset_id: adminPBody.data.asset.id,
            p_ambulance_photo_id: adminABody.data.asset.id,
            p_rate_paise_per_km: 1900,
          },
        );

        const { error: selfApproveErr } = await adminApplicant.client.rpc(
          "admin_review_driver",
          {
            p_application_id: selfSub.application.id,
            p_decisions: {
              application_decision: "approved",
              documents: {
                driving_license: { status: "verified" },
                aadhaar_or_id: { status: "verified" },
                vehicle_rc: { status: "verified" },
                vehicle_insurance: { status: "verified" },
                ambulance_permit: { status: "verified" },
              },
              portrait: { status: "approved" },
              ambulance_photo: { status: "approved" },
              ambulance: { status: "approved" },
              facilities: { [stretcherId]: { status: "verified" } },
              service_city: { status: "approved" },
            },
          },
        );
        assertExists(selfApproveErr);
        assertStringIncludes(selfApproveErr.message, "[FORBIDDEN]");
      },
    );

    await t.step(
      "13.3 Centralized eligibility, set_request_availability gates, material change re-review & revocation",
      async () => {
        // Pending driverB cannot enable requests -> DRIVER_INELIGIBLE
        await driverB.client.rpc("ensure_pending_rider_identity");
        const { data: bRider } = await adminClient
          .from("riders")
          .select("id")
          .eq("user_id", driverB.id)
          .single();
        assertExists(bRider);
        createdRiderIds.push(bRider.id);

        const { error: pendingEnableErr } = await driverB.client.rpc(
          "set_request_availability",
          { p_enabled: true },
        );
        assertExists(pendingEnableErr);
        assertStringIncludes(pendingEnableErr.message, "[DRIVER_INELIGIBLE]");

        // Approved driverA defaults to requests_enabled = false, eligible_for_requests = false until working hours are set
        const { data: eligBeforeHours, error: eligBeforeHoursErr } =
          await driverA.client.rpc("get_driver_v2_eligibility");
        assertEquals(eligBeforeHoursErr, null);
        assertEquals(eligBeforeHours.is_eligible_for_requests, false);
        assertEquals(eligBeforeHours.checks.working_hours_configured, false);
        assertEquals("calendar_gated_until_phase_14" in eligBeforeHours, false);

        // Configure working hours -> driverA becomes eligible_for_requests = true
        const { error: schedErr } = await driverA.client.rpc(
          "set_driver_schedule",
          {
            p_weekly_windows: [
              { weekday: 1, start_minute: 480, end_minute: 1080 },
            ],
            p_revision: 1,
          },
        );
        assertEquals(schedErr, null);

        const { data: eligBefore, error: eligBeforeErr } =
          await driverA.client.rpc("get_driver_v2_eligibility");
        assertEquals(eligBeforeErr, null);
        assertEquals(eligBefore.is_eligible_for_requests, true);
        assertEquals(eligBefore.is_currently_receiving_requests, false);
        assertEquals(eligBefore.requests_enabled, false);
        assertEquals(eligBefore.checks.working_hours_configured, true);

        // Dues-blocked approved driverA cannot enable requests -> COMMISSION_DUES_LIMIT_REACHED
        await adminClient
          .from("riders")
          .update({
            is_dues_blocked: true,
            unpaid_cash_rides_count: 5,
            commission_due_paise: 1000,
          })
          .eq("id", driverARiderId);

        const { error: duesEnableErr } = await driverA.client.rpc(
          "set_request_availability",
          { p_enabled: true },
        );
        assertExists(duesEnableErr);
        assertStringIncludes(
          duesEnableErr.message,
          "[COMMISSION_DUES_LIMIT_REACHED]",
        );

        // Clear dues block -> set_request_availability(true) succeeds!
        await adminClient
          .from("riders")
          .update({
            is_dues_blocked: false,
            unpaid_cash_rides_count: 0,
            commission_due_paise: 0,
          })
          .eq("id", driverARiderId);

        const { data: enabledRes, error: enableErr } = await driverA.client.rpc(
          "set_request_availability",
          { p_enabled: true },
        );
        assertEquals(enableErr, null);
        assertEquals(enabledRes.requests_enabled, true);
        assertEquals(enabledRes.is_currently_receiving_requests, true);

        const { data: predTrue } = await adminClient.rpc(
          "is_driver_v2_profile_eligible",
          { p_rider_id: driverARiderId, p_require_requests_enabled: true },
        );
        assertEquals(predTrue, true);

        // Material profile change: uploading a replacement portrait (v2) invalidates approved_portrait_id,
        // forces requests_enabled = false, and blocks re-enabling until admin moderates v2
        const p2Res = await fetch(`${env.functionsUrl}/upload-driver-photo`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${driverA.accessToken}`,
          },
          body: buildMultipartRequest(
            MINIMAL_PNG_BYTES,
            "portrait-v2.png",
            "image/png",
          ),
        });
        assertEquals(p2Res.status, 201);
        const p2Body = await p2Res.json();
        portraitV2Id = p2Body.data.asset.id as string;
        portraitV2Path = p2Body.data.asset.storage_path as string;
        createdStorageCleanup.push({
          bucket: "driver-display-media",
          path: portraitV2Path,
        });
        assertNotEquals(portraitV2Id, portraitV1Id);

        const { data: afterPortraitSwap } = await driverA.client.rpc(
          "get_driver_v2_eligibility",
        );
        assertEquals(afterPortraitSwap.requests_enabled, false);
        assertEquals(afterPortraitSwap.checks.portrait_approved, false);

        const { error: unapprovedPortraitErr } = await driverA.client.rpc(
          "set_request_availability",
          { p_enabled: true },
        );
        assertExists(unapprovedPortraitErr);
        assertStringIncludes(
          unapprovedPortraitErr.message,
          "[DRIVER_INELIGIBLE]",
        );

        // Admin approves v2 portrait -> driverA can re-enable requests
        const { error: modOkErr } = await adminUser.client.rpc(
          "admin_moderate_display_asset",
          {
            p_asset_type: "driver_portrait",
            p_asset_id: portraitV2Id,
            p_status: "approved",
          },
        );
        assertEquals(modOkErr, null);

        const { data: reEnabledRes, error: reEnableErr } =
          await driverA.client.rpc("set_request_availability", {
            p_enabled: true,
          });
        assertEquals(reEnableErr, null);
        assertEquals(reEnabledRes.requests_enabled, true);

        // Material city change resets city membership to pending and disables requests
        const { data: cityChgRes, error: cityChgErr } =
          await driverA.client.rpc("update_driver_service_city", {
            p_city_id: mumbaiId,
          });
        assertEquals(cityChgErr, null);
        assertEquals(cityChgRes.requests_enabled, false);
        assertEquals(cityChgRes.membership.approval_status, "pending");

        // Restore Pune city approval for suspension/revocation tests
        await adminClient
          .from("driver_service_locations")
          .update({ is_active: false })
          .eq("rider_id", driverARiderId)
          .eq("city_id", mumbaiId);
        await adminClient
          .from("driver_service_locations")
          .update({ is_active: true, approval_status: "approved" })
          .eq("rider_id", driverARiderId)
          .eq("city_id", puneId);

        await driverA.client.rpc("set_request_availability", {
          p_enabled: true,
        });

        // Suspension forces requests_enabled = false without deleting history, and blocks re-enabling
        const { data: suspRes, error: suspErr } = await adminUser.client.rpc(
          "admin_set_rider_status",
          {
            p_rider_id: driverARiderId,
            p_approval_status: "suspended",
            p_reason: "Compliance review",
          },
        );
        assertEquals(suspErr, null);
        assertEquals(suspRes.rider.approval_status, "suspended");
        assertEquals(suspRes.rider.requests_enabled, false);

        const { error: suspEnableErr } = await driverA.client.rpc(
          "set_request_availability",
          { p_enabled: true },
        );
        assertExists(suspEnableErr);
        assertStringIncludes(suspEnableErr.message, "[DRIVER_INELIGIBLE]");

        // History remains intact
        const { data: preservedReviews } = await adminClient
          .from("driver_application_reviews")
          .select("id")
          .eq("rider_id", driverARiderId);
        assertEquals(preservedReviews?.length, 2);

        // Reactivate driver, then suspend account -> forces requests_enabled = false and raises ACCOUNT_SUSPENDED
        await adminUser.client.rpc("admin_set_rider_status", {
          p_rider_id: driverARiderId,
          p_approval_status: "approved",
        });
        await driverA.client.rpc("set_request_availability", {
          p_enabled: true,
        });

        await adminUser.client.rpc("admin_update_account_status", {
          p_target_user_id: driverA.id,
          p_status: "suspended",
          p_reason: "Inactive user test",
        });

        const { error: inactiveEnableErr } = await driverA.client.rpc(
          "set_request_availability",
          { p_enabled: true },
        );
        assertExists(inactiveEnableErr);
        assertStringIncludes(inactiveEnableErr.message, "[ACCOUNT_SUSPENDED]");

        const { data: predFalse } = await adminClient.rpc(
          "is_driver_v2_profile_eligible",
          { p_rider_id: driverARiderId, p_require_requests_enabled: false },
        );
        assertEquals(predFalse, false);
      },
    );
  } finally {
    // Clean up Storage objects
    const byBucket = new Map<string, string[]>();
    for (const item of createdStorageCleanup) {
      const list = byBucket.get(item.bucket) ?? [];
      list.push(item.path);
      byBucket.set(item.bucket, list);
    }
    for (const [bucket, paths] of byBucket.entries()) {
      await adminClient.storage.from(bucket).remove(paths);
    }

    if (createdRiderIds.length > 0) {
      await adminClient
        .from("riders")
        .update({ approved_portrait_id: null, application_id: null })
        .in("id", createdRiderIds);
      await adminClient
        .from("driver_application_reviews")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_applications")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("ambulance_photos")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_portraits")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("ambulances")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_service_locations")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_documents")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }

    for (const uid of createdUserIds) {
      await adminClient.auth.admin.deleteUser(uid);
    }
  }
});
